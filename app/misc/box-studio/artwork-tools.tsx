"use client";
/**
 * 🎨 Box Studio — แผงเครื่องมือโหมด "ใส่ลาย" (PC = แผงซ้ายแทนช่องขนาด · มือถือ = ใต้แบบคลี่ แบ่งแท็บ)
 *   เพิ่ม: รูป/โลโก้ (ของกลาง ImageAttachKeys + คลังรูป) · ข้อความ (ของกลาง FontSelect) · QR/บาร์โค้ด (เลือก SKU ด้วย SkuPicker)
 *   ด้านนี้: สีพื้น · รายการชิ้น (เลือก ขึ้น/ลงชั้น ทำสำเนา ลบ) · แก้ชิ้นที่เลือก (ตำแหน่ง ขนาด มุม ฟอนต์ สี)
 *   ใช้ลายนี้ซ้ำกับด้านอื่น · ลายพื้นทั้งแผ่น · เส้นนำ (ตัดตก/ปลอดภัย/ดูด) · ตรวจลาย · ส่งออก PDF โรงพิมพ์/ใบอนุมัติ
 *   ทุกการแก้ย้อนได้ด้วยปุ่มย้อนกลับ/Ctrl+Z ของตัวแก้
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ImageAttachKeys } from "@/components/image-attach";
import { FontSelect } from "@/components/font-select";
import { SkuPicker } from "@/components/pickers";
import { r2ImageUrl } from "@/lib/r2-image";
import { ART_FONTS, ART_SWATCHES, imageDpi, itemLabel, textFontMm, MIN_PRINT_DPI, type ArtItem } from "@/lib/box-artwork";
import type { ArtEditor } from "./artwork-state";
import { ArtworkExportButtons } from "./artwork-export";

const inp = "h-8 w-full rounded-md border border-slate-200 px-2 text-xs disabled:bg-slate-50";
const btn = "inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40";

function Num({ label, value, onChange, step = 1, disabled }: { label: string; value: number; onChange: (v: number) => void; step?: number; disabled?: boolean }) {
  const [txt, setTxt] = useState<string | null>(null);
  return (
    <label className="block text-[10px] text-slate-500">{label}
      <input type="number" step={step} disabled={disabled} className={inp} value={txt ?? String(Math.round(value * 10) / 10)}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={() => { if (txt != null) { const n = Number(txt); if (Number.isFinite(n)) onChange(n); setTxt(null); } }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </label>
  );
}
function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return <div className="space-y-1.5 border-b border-slate-100 py-2.5 last:border-0"><div className="flex items-center justify-between text-xs font-semibold text-slate-700">{title}{right}</div>{children}</div>;
}

export function ArtworkTools({ a, compact, onUndo, name, version }: { a: ArtEditor; compact?: boolean; onUndo: () => void; name: string; version: number }) {
  const t = useT();
  const [tab, setTab] = useState<"add" | "panel" | "reuse" | "check">("add");
  const show = (k: typeof tab) => !compact || tab === k;
  const ro = a.readOnly;
  const pn = a.selPanel;
  const pa = a.panelArt(a.selKey);
  const it = a.selItem;
  const warn = a.issues.length;

  const panelSelect = (
    <select value={a.selKey ?? ""} onChange={(e) => { a.setSelKey(e.target.value); a.setSelId(null); }} className={inp} aria-label={t("ด้านที่ใส่ลาย", "Panel")}>
      {a.sheets.map((s) => (
        <optgroup key={s.partCode} label={t(s.th, s.en)}>
          {s.panels.map((p) => <option key={p.key} value={p.key}>{t(p.th, p.en)}{a.art.panels[p.key] ? " •" : ""}</option>)}
        </optgroup>
      ))}
    </select>
  );

  const addBox = (
    <Section title={t("เพิ่มลงด้านนี้", "Add to this panel")}>
      <ImageAttachKeys value={[]} onChange={(keys) => a.addImages(keys)} folder="box-studio-art" maxSize={4000} libraryKey="box-studio-art" disabled={ro || !pn} contextLabel={t("ลายกล่อง", "Box artwork")} />
      <div className="flex flex-wrap gap-1">
        <button type="button" disabled={ro || !pn} onClick={() => a.addText()} className={btn}><Icon value="i:typography" />{t("ข้อความ", "Text")}</button>
        <button type="button" disabled={ro || !pn} onClick={() => a.addCode("qr")} className={btn}><Icon value="i:qrcode" />QR</button>
        <button type="button" disabled={ro || !pn} onClick={() => a.addCode("code128", "SKU")} className={btn}><Icon value="i:barcode" />{t("บาร์โค้ด", "Barcode")}</button>
      </div>
      {a.usedImages.length > 0 && <>
        <div className="text-[10px] text-slate-500">{t("รูปที่ใช้ในกล่องนี้ — แตะเพื่อวางซ้ำบนด้านที่เลือก", "Images in this box — tap to place on the selected panel")}</div>
        <div className="flex flex-wrap gap-1">
          {a.usedImages.map((k) => (
            <button key={k} type="button" disabled={ro || !pn} onClick={() => a.addImages([k])} className="h-10 w-10 overflow-hidden rounded border border-slate-200 bg-slate-50 hover:ring-2 hover:ring-indigo-300 disabled:opacity-40" title={t("วางรูปนี้", "Place this image")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(k, 120) ?? ""} alt="" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      </>}
    </Section>
  );

  const itemsBox = (
    <Section title={t("ชิ้นบนด้านนี้", "Items on this panel")}>
      {!pa.items.length && <div className="text-[11px] text-slate-400">{t("ยังไม่มี — เพิ่มรูป ข้อความ หรือ QR", "None yet — add an image, text or QR")}</div>}
      {[...pa.items].reverse().map((x) => (
        <div key={x.id} className={`flex items-center gap-1 rounded-md px-1.5 py-1 text-xs ${x.id === a.selId ? "bg-indigo-50 text-indigo-800" : "hover:bg-slate-50"}`}>
          <button type="button" onClick={() => a.setSelId(x.id)} className="flex min-w-0 flex-1 items-center gap-1 text-left">
            <Icon value={x.kind === "image" ? "i:photo" : x.kind === "text" ? "i:typography" : x.format === "qr" ? "i:qrcode" : "i:barcode"} />
            <span className="truncate">{x.kind === "image" ? t("รูป", "Image") : itemLabel(x)}</span>
          </button>
          {!ro && <>
            <button type="button" onClick={() => a.moveLayer(x.id, 1)} className="rounded p-0.5 hover:bg-white" title={t("ขึ้นชั้นบน", "Bring forward")} aria-label={t("ขึ้นชั้นบน", "Bring forward")}><Icon value="i:arrow-up" /></button>
            <button type="button" onClick={() => a.moveLayer(x.id, -1)} className="rounded p-0.5 hover:bg-white" title={t("ลงชั้นล่าง", "Send backward")} aria-label={t("ลงชั้นล่าง", "Send backward")}><Icon value="i:arrow-down" /></button>
            <button type="button" onClick={() => a.duplicateItem(x.id)} className="rounded p-0.5 hover:bg-white" title={t("ทำสำเนา", "Duplicate")} aria-label={t("ทำสำเนา", "Duplicate")}><Icon value="i:copy" /></button>
            <button type="button" onClick={() => a.removeItem(x.id)} className="rounded p-0.5 text-rose-600 hover:bg-white" title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")}><Icon value="i:trash" /></button>
          </>}
        </div>
      ))}
    </Section>
  );

  const itemEditor = it && pn && <ItemEditor a={a} it={it} />;

  const bgBox = (
    <Section title={t("สีพื้นด้านนี้", "Panel background")} right={pa.bg && !ro ? <button type="button" onClick={() => a.setBg(null)} className="text-[11px] font-normal text-slate-500 hover:underline">{t("ไม่มีสี", "None")}</button> : null}>
      <div className="flex flex-wrap items-center gap-1">
        {ART_SWATCHES.map((c) => (
          <button key={c} type="button" disabled={ro || !pn} onClick={() => a.setBg(c)} aria-label={c}
            className={`h-6 w-6 rounded border ${pa.bg === c ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`} style={{ background: c }} />
        ))}
        <input type="color" disabled={ro || !pn} value={pa.bg ?? "#ffffff"} onChange={(e) => a.setBg(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-slate-300" aria-label={t("เลือกสีเอง", "Custom color")} />
      </div>
    </Section>
  );

  const sheetBox = (
    <Section title={t("ลายพื้นทั้งแผ่น", "Full-sheet background")}>
      <p className="text-[10px] text-slate-500">{t("รูปเดียวคลุมทุกด้าน (อยู่ใต้สีพื้นและชิ้นของแต่ละด้าน) — รอยต่อที่มุมกล่องอาจเหลื่อมเล็กน้อย", "One image across every panel (under panel colors and items) — corners may not line up exactly")}</p>
      <ImageAttachKeys value={a.art.sheet ? [a.art.sheet.key] : []} onChange={(keys) => a.setSheet(keys.length ? { key: keys[keys.length - 1], fit: a.art.sheet?.fit ?? "cover", opacity: a.art.sheet?.opacity ?? 1 } : null)}
        folder="box-studio-art" maxSize={6000} libraryKey="box-studio-art" disabled={ro} contextLabel={t("ลายพื้นกล่อง", "Box background")} />
      {a.art.sheet && <div className="flex flex-wrap items-center gap-2 text-xs">
        {(["cover", "contain"] as const).map((f) => <button key={f} type="button" disabled={ro} onClick={() => a.setSheet({ ...a.art.sheet!, fit: f })} className={`${btn} ${a.art.sheet!.fit === f ? "border-indigo-300 bg-indigo-50 text-indigo-700" : ""}`}>{f === "cover" ? t("เต็มแผ่น", "Fill") : t("ทั้งรูป", "Fit")}</button>)}
        <label className="flex items-center gap-1 text-[11px] text-slate-500">{t("จาง", "Opacity")}<input type="range" min={0.1} max={1} step={0.05} disabled={ro} value={a.art.sheet.opacity} onChange={(e) => a.setSheet({ ...a.art.sheet!, opacity: Number(e.target.value) })} /></label>
      </div>}
    </Section>
  );

  const [reuse, setReuse] = useState<string[]>([]);
  const toast = useToast();
  const reuseBox = (
    <Section title={t("ใช้ลายด้านนี้ซ้ำกับ", "Reuse this panel's artwork on")}>
      {!pa.items.length && !pa.bg ? <div className="text-[11px] text-slate-400">{t("ด้านนี้ยังไม่มีลาย", "This panel has no artwork yet")}</div> : <>
        <div className="flex flex-wrap gap-1">
          {a.panels.filter((p) => p.key !== a.selKey).map((p) => {
            const on = reuse.includes(p.key);
            return <button key={p.key} type="button" disabled={ro} onClick={() => setReuse(on ? reuse.filter((x) => x !== p.key) : [...reuse, p.key])}
              className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-300 text-slate-600"}`}>{t(p.th, p.en)}{a.art.panels[p.key] ? " •" : ""}</button>;
          })}
        </div>
        <button type="button" disabled={ro || !reuse.length} onClick={() => { a.copyTo(reuse); toast.undo(t(`คัดลอกลายไป ${reuse.length} ด้านแล้ว (ด้านที่มีลายเดิมถูกแทนที่)`, `Copied to ${reuse.length} panels (existing artwork replaced)`), onUndo); setReuse([]); }} className={btn}>
          <Icon value="i:copy" />{t(`คัดลอกไป ${reuse.length} ด้าน`, `Copy to ${reuse.length} panels`)}
        </button>
        <p className="text-[10px] text-slate-400">{t("ข้อความหันตั้งตรงตามด้านใหม่ให้เอง · ด้านที่เล็กกว่าย่อชิ้นให้พอดี", "Text turns upright for each panel · items shrink to fit smaller panels")}</p>
      </>}
      {(pa.items.length > 0 || pa.bg) && !ro && <button type="button" onClick={() => { a.clearPanel(); toast.undo(t("ล้างลายด้านนี้แล้ว", "Panel artwork cleared"), onUndo); }} className={`${btn} text-rose-600`}><Icon value="i:eraser" />{t("ล้างลายด้านนี้", "Clear this panel")}</button>}
    </Section>
  );

  const guideBox = (
    <Section title={t("เส้นนำ", "Guides")}>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
        <label className="flex items-center gap-1"><input type="checkbox" checked={a.guides.bleed} onChange={(e) => a.setGuides({ ...a.guides, bleed: e.target.checked })} />{t("ขอบตัดตก", "Bleed")}</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={a.guides.safe} onChange={(e) => a.setGuides({ ...a.guides, safe: e.target.checked })} />{t("ระยะปลอดภัย", "Safe area")}</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={a.snap} onChange={(e) => a.setSnap(e.target.checked)} />{t("ดูดเข้าแนว", "Snap")}</label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Num label={t("ตัดตก (มม.)", "Bleed (mm)")} value={a.art.bleed} disabled={ro} step={0.5} onChange={(v) => a.setLimits(Math.max(0, Math.min(10, v)), a.art.safe)} />
        <Num label={t("ปลอดภัย (มม.)", "Safe (mm)")} value={a.art.safe} disabled={ro} step={0.5} onChange={(v) => a.setLimits(a.art.bleed, Math.max(0, Math.min(30, v)))} />
      </div>
    </Section>
  );

  const checkBox = (
    <Section title={t("ตรวจลาย", "Artwork check")}>
      {!warn ? <div className="flex items-center gap-1.5 text-xs text-emerald-700"><Icon value="i:circle-check" />{t("ไม่พบปัญหา", "No problems found")}</div>
        : a.issues.map((x, i) => (
          <button key={i} type="button" onClick={() => { a.setSelKey(x.panelKey); a.setSelId(x.itemId ?? null); }} className="flex w-full items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-left text-[11px] text-amber-800 hover:bg-amber-100">
            <Icon value="i:alert-triangle" /><span>{t(x.th, x.en)}</span>
          </button>
        ))}
    </Section>
  );

  const exportBox = (
    <Section title={t("ส่งออก", "Export")}>
      <ArtworkExportButtons a={a} name={name} version={version} />
    </Section>
  );

  return (
    <div className="text-sm">
      <div className="space-y-1 pb-1">
        <div className="text-xs font-semibold text-slate-700">{t("ใส่ลาย · ด้านที่เลือก", "Artwork · selected panel")}</div>
        {panelSelect}
        {a.selKey && a.covers[a.selKey] && <div className="flex items-start gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800"><Icon value="i:eye-off" /><span>{t(a.covers[a.selKey].th, a.covers[a.selKey].en)}</span></div>}
        {ro && <div className="text-[11px] text-slate-400">{t("อ่านอย่างเดียว", "Read-only")}</div>}
      </div>
      {compact && (
        <div className="sticky top-0 z-10 grid grid-cols-4 gap-1 bg-white py-1">
          {([["add", "i:photo", t("ชิ้นลาย", "Items")], ["panel", "i:palette", t("สีพื้น", "Colors")], ["reuse", "i:copy", t("ใช้ซ้ำ", "Reuse")], ["check", "i:checklist", t("ตรวจ/ส่ง", "Check")]] as const).map(([k, ic, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`relative flex flex-col items-center rounded-md border py-1 text-[11px] ${tab === k ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>
              <Icon value={ic} />{l}{k === "check" && warn > 0 && <span className="absolute right-1 top-0.5 rounded-full bg-amber-500 px-1 text-[9px] text-white">{warn}</span>}
            </button>
          ))}
        </div>
      )}
      {show("add") && <>{itemEditor}{addBox}{itemsBox}</>}
      {show("panel") && <>{bgBox}{sheetBox}</>}
      {show("reuse") && reuseBox}
      {show("check") && <>{checkBox}{guideBox}{exportBox}</>}
    </div>
  );
}

function ItemEditor({ a, it }: { a: ArtEditor; it: ArtItem }) {
  const t = useT();
  const ro = a.readOnly;
  const pn = a.selPanel!;
  const up = (patch: Partial<ArtItem>) => a.updateItem(it.id, patch);
  const px = it.kind === "image" ? a.sizes[it.key] : undefined;
  const dpi = it.kind === "image" && px ? Math.round(imageDpi(it, px)) : null;
  const fit = (bleed: boolean) => {
    const W = pn.frameW + (bleed ? 2 * a.art.bleed : 0), H = pn.frameH + (bleed ? 2 * a.art.bleed : 0);
    const asp = it.w / it.h;
    const w = bleed ? Math.max(W, H * asp) : Math.min(W - 2 * a.art.safe, (H - 2 * a.art.safe) * asp);
    up({ x: 0, y: 0, rot: 0, w: Math.round(w * 10) / 10, h: Math.round((w / asp) * 10) / 10 });
  };
  return (
    <Section title={t("ชิ้นที่เลือก", "Selected item")} right={<button type="button" onClick={() => a.setSelId(null)} className="text-[11px] font-normal text-slate-500 hover:underline">{t("เลิกเลือก", "Deselect")}</button>}>
      {it.kind === "text" && <>
        <textarea disabled={ro} rows={2} value={it.text} onChange={(e) => a.updateText(it.id, { text: e.target.value })} className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs" placeholder={t("พิมพ์ข้อความ (ไทย/อังกฤษ · Enter = ขึ้นบรรทัด)", "Type text (Enter = new line)")} />
        <FontSelect value={it.font} onChange={(v) => a.updateText(it.id, { font: v })} size="sm"
          options={ART_FONTS.map((f) => ({ value: f.value, label: f.label, family: f.family }))} googleFonts={ART_FONTS.filter((f) => f.google).map((f) => f.value)} />
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" disabled={ro} onClick={() => a.updateText(it.id, { bold: !it.bold })} aria-pressed={it.bold} className={`${btn} ${it.bold ? "border-indigo-300 bg-indigo-50 text-indigo-700" : ""}`}><Icon value="i:bold" /></button>
          {(["left", "center", "right"] as const).map((al) => <button key={al} type="button" disabled={ro} onClick={() => up({ align: al })} aria-pressed={it.align === al} className={`${btn} ${it.align === al ? "border-indigo-300 bg-indigo-50 text-indigo-700" : ""}`} aria-label={al}><Icon value={`i:align-${al}`} /></button>)}
          <input type="color" disabled={ro} value={it.color} onChange={(e) => up({ color: e.target.value })} className="h-7 w-8 cursor-pointer rounded border border-slate-300" aria-label={t("สีข้อความ", "Text color")} />
          <div className="w-20"><Num label={t("ขนาดตัว (มม.)", "Size (mm)")} value={textFontMm(it)} step={0.5} disabled={ro} onChange={(v) => a.updateText(it.id, { fontMm: Math.max(1, Math.min(300, v)) })} /></div>
        </div>
      </>}
      {it.kind === "image" && <>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" disabled={ro} onClick={() => fit(false)} className={btn}><Icon value="i:arrows-minimize" />{t("พอดีเขตปลอดภัย", "Fit safe area")}</button>
          <button type="button" disabled={ro} onClick={() => fit(true)} className={btn}><Icon value="i:arrows-maximize" />{t("เต็มด้าน (ถึงตัดตก)", "Fill to bleed")}</button>
        </div>
        <label className="flex items-center gap-2 text-[11px] text-slate-500">{t("ความทึบ", "Opacity")}<input type="range" min={0.05} max={1} step={0.05} disabled={ro} value={it.opacity} onChange={(e) => up({ opacity: Number(e.target.value) })} className="flex-1" /></label>
        {dpi != null && <div className={`text-[11px] ${dpi < MIN_PRINT_DPI ? "text-amber-700" : "text-slate-500"}`}>{t(`ความละเอียดเมื่อพิมพ์ ~${dpi} dpi (รูป ${px!.w}×${px!.h} px)`, `Print resolution ~${dpi} dpi (${px!.w}×${px!.h} px)`)}</div>}
      </>}
      {it.kind === "code" && <>
        <div className="flex gap-1">
          {(["qr", "code128"] as const).map((f) => <button key={f} type="button" disabled={ro} onClick={() => up({ format: f, ...(f === "qr" ? { h: Math.max(it.w, it.h), w: Math.max(it.w, it.h) } : { h: Math.round(it.w * 0.45) }) })} className={`${btn} ${it.format === f ? "border-indigo-300 bg-indigo-50 text-indigo-700" : ""}`}>{f === "qr" ? "QR" : t("บาร์โค้ด", "Barcode")}</button>)}
          <input type="color" disabled={ro} value={it.color} onChange={(e) => up({ color: e.target.value })} className="h-7 w-8 cursor-pointer rounded border border-slate-300" aria-label={t("สี", "Color")} />
        </div>
        <input disabled={ro} value={it.value} onChange={(e) => up({ value: e.target.value })} className={inp} placeholder={t("ลิงก์ หรือ รหัส", "Link or code")} />
        <div className="text-[10px] text-slate-500">{t("หรือเลือก SKU (ใช้บาร์โค้ด/รหัสของสินค้า)", "Or pick a SKU (uses its barcode/code)")}</div>
        <SkuPicker value={null} disabled={ro} onChange={(s) => { if (s) up({ value: s.barcode || s.code, skuCode: s.code }); }} placeholder={it.skuCode ? `SKU ${it.skuCode}` : t("เลือก SKU...", "Pick SKU...")} />
      </>}
      <div className="grid grid-cols-5 gap-1">
        <Num label="X" value={it.x} disabled={ro} onChange={(v) => up({ x: v })} />
        <Num label="Y" value={it.y} disabled={ro} onChange={(v) => up({ y: v })} />
        <Num label={t("กว้าง", "W")} value={it.w} disabled={ro} onChange={(v) => { const w = Math.max(1, v); up(it.kind === "text" ? { w, h: Math.round(it.h * (w / it.w) * 10) / 10 } : { w }); }} />
        <Num label={t("สูง", "H")} value={it.h} disabled={ro} onChange={(v) => { const h = Math.max(1, v); up(it.kind === "text" ? { h, w: Math.round(it.w * (h / it.h) * 10) / 10 } : { h }); }} />
        <Num label={t("หมุน°", "Rot°")} value={it.rot} disabled={ro} onChange={(v) => up({ rot: ((Math.round(v) % 360) + 360) % 360 })} />
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" disabled={ro} onClick={() => up({ x: 0, y: 0 })} className={btn}><Icon value="i:focus-centered" />{t("จัดกลาง", "Center")}</button>
        <button type="button" disabled={ro} onClick={() => up({ rot: (it.rot + 90) % 360 })} className={btn}><Icon value="i:rotate-clockwise" />90°</button>
        <button type="button" disabled={ro} onClick={() => a.duplicateItem(it.id)} className={btn}><Icon value="i:copy" />{t("สำเนา", "Duplicate")}</button>
        <button type="button" disabled={ro} onClick={() => a.removeItem(it.id)} className={`${btn} text-rose-600`}><Icon value="i:trash" />{t("ลบ", "Delete")}</button>
      </div>
      <p className="text-[10px] text-slate-400">{t("X/Y = มม. จากกึ่งกลางด้าน (ตามทิศตั้งตรงเมื่อพับ)", "X/Y = mm from the panel center (upright when folded)")}</p>
    </Section>
  );
}
