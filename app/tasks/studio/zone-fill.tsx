"use client";

/**
 * 🎨 Creative Studio รอบ 8 — ใส่ "ของจริง" ลงกล่องจัดวาง (เจ้าของเลือก 2026-12-04)
 *   ZoneTypeMenu  = กด "+ กล่อง" แล้วเลือกก่อนว่าเพิ่มกล่องอะไร
 *   ZoneFillPanel = แผงใต้กล่องที่เลือก — ปุ่มตามชนิดกล่อง (lib/creative-studio-refs zoneFillKind)
 *     โลโก้/รูปประกอบ → คลังรูป (AssetPicker) · สินค้า → SKU (SkuPicker ใช้รูป SKU) · ราคา → Parent SKU ดึงราคาขาย + ราคาเต็มขีดฆ่า
 *     หัวข้อ/รอง/ปุ่ม/ข้อความ → ✨ AI คิดให้จากรูป 3 แบบ (ศูนย์ AI "ai.studio_copy" · ปิด = โหมด prompt) · ป้าย/สติกเกอร์ → ElementMaker
 *   ของที่ใส่ไปอยู่ในผลอ่าน (บันทึกพร้อมปุ่มบันทึก · ย้อนได้) แล้วไหลไปแบบร่างอัตโนมัติ · เอาออกได้ (ย้อนได้)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { AssetPicker } from "@/components/asset-picker";
import { SkuPicker, ParentSkuPicker } from "@/components/pickers";
import { AiPromptDialog, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import { ZONE_TYPES, baht, zoneFillKind, zoneInfo, type RefZone, type ZoneFill, type ZoneType } from "@/lib/creative-studio-refs";
import { STUDIO_COPY_KEY, parseCopyOptions } from "@/lib/creative-studio-elements";
import { studioWrite } from "./use-studio";
import { ElementMaker } from "./element-maker";

const img = (key: string, w = 300) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;

/** เมนูเลือกชนิดกล่องก่อนเพิ่ม (ปุ่ม + กล่อง) */
export function ZoneTypeMenu({ onPick, className = "", label }: { onPick: (t: ZoneType) => void; className?: string; label?: React.ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={box} className="relative inline-block">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={className}>
        {label ?? <><Icon name="plus" /> {t("กล่อง", "Box")}</>}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <p className="px-2 py-1 text-[11px] text-slate-400">{t("เพิ่มกล่องอะไร?", "Add which box?")}</p>
          {ZONE_TYPES.map((z) => (
            <button key={z.key} type="button" role="menuitem" onClick={() => { setOpen(false); onPick(z.key); }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-violet-50">
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: z.color }} /> {t(z.th, z.en)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ZoneFillPanel({ projectId, refId, refR2 = null, zone, setZ, editable, phone, colors, mood }: {
  projectId: string; refId: string; refR2?: string | null; zone: RefZone; setZ: (p: Partial<RefZone>) => void;
  editable: boolean; phone: boolean; colors: string[]; mood: string;
}) {
  const t = useT();
  const toast = useToast();
  const kind = zoneFillKind(zone.t);
  const f = zone.f;
  const [assetOpen, setAssetOpen] = useState(false);
  const [elOpen, setElOpen] = useState(false);
  const [priceBusy, setPriceBusy] = useState(false);
  const [lastCompare, setLastCompare] = useState<number | null>(f?.compare ?? null);
  const [options, setOptions] = useState<string[]>([]);
  const [copyBusy, setCopyBusy] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const ai = useAiPrompt(STUDIO_COPY_KEY);

  const setFill = (next: ZoneFill | undefined, extra: Partial<RefZone> = {}) => setZ({ f: next, ...extra });
  const clear = () => {
    const prev = { f: zone.f, c: zone.c };
    setFill(undefined);
    toast.undo(t("เอาของออกจากกล่องแล้ว", "Cleared the box"), () => setZ(prev));
  };

  async function pickParent(p: { id: string; code: string; name: string } | null) {
    if (!p) return;
    setPriceBusy(true);
    try {
      const r = await apiFetch(`/api/studio/price?parent=${p.id}`);
      const j = await r.json();
      if (!r.ok || !j.data) throw new Error(j.error || t("โหลดราคาไม่สำเร็จ", "Could not load price"));
      const d = j.data as { price: number; compare?: number; range: boolean };
      setLastCompare(d.compare ?? null);
      setFill({ price: d.price, compare: d.compare, label: p.code, src: { kind: "parent", id: p.id, code: p.code } }, { c: `${d.range ? t("เริ่ม ", "From ") : ""}${baht(d.price)}` });
      toast.success(t(`ดึงราคา ${p.code} แล้ว`, `Price loaded for ${p.code}`));
    } catch (e) { toast.error((e as Error).message); }
    finally { setPriceBusy(false); }
  }

  async function thinkCopy() {
    if (ai.mode !== "api") { setPromptOpen(true); return; }
    setCopyBusy(true);
    try {
      const j = await studioWrite<{ data: { options: string[] } }>(`/api/studio/references/${refId}/copy`, "POST", { t: zone.t, current: zone.c });
      setOptions(j.data.options);
    } catch (e) { toast.error((e as Error).message); void ai.reload(); ai.setPick("prompt"); }
    finally { setCopyBusy(false); }
  }
  const loadPrompt = async () => {
    const r = await apiFetch(`/api/studio/references/${refId}/copy?t=${zone.t}&current=${encodeURIComponent(zone.c.slice(0, 200))}`);
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || t("เตรียม prompt ไม่สำเร็จ", "Could not prepare prompt"));
    return { prompt: j.data.prompt as string, images: j.data.image ? [img(j.data.image, 1200)] : [] };
  };
  const chooseOption = (s: string) => {
    const prev = zone.c;
    setZ({ c: s });
    toast.undo(t("ใส่ข้อความแล้ว", "Text applied"), () => setZ({ c: prev }));
  };

  const thumb = f?.r2 && (
    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded border border-slate-200 bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:12px_12px]">
      <img src={img(f.r2)} alt={f.label ?? ""} className="h-full w-full object-contain" />
    </div>
  );
  const BTN = "inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-xs text-violet-700 hover:bg-violet-100 disabled:opacity-50";

  return (
    <div className="mt-1.5 space-y-1.5 border-t border-dashed border-slate-200 pt-1.5" onClick={(e) => e.stopPropagation()}>
      {(f?.r2 || f?.price != null) && (
        <div className="flex items-center gap-2">
          {thumb}
          <div className="min-w-0 flex-1 text-xs">
            {f.price != null && <p className="font-semibold text-rose-600">{baht(f.price)}{f.compare ? <span className="ml-1 font-normal text-slate-400 line-through">{baht(f.compare)}</span> : null}</p>}
            <p className="truncate text-slate-500">{f.label ?? t(zoneInfo(zone.t).th, zoneInfo(zone.t).en)}</p>
          </div>
          {editable && <button type="button" onClick={clear} className="text-slate-400 hover:text-rose-600" title={t("เอาออก", "Remove")} aria-label={t("เอาออก", "Remove")}><Icon name="x" /></button>}
        </div>
      )}
      {editable && kind === "asset" && (
        <button type="button" className={BTN} onClick={() => setAssetOpen(true)}><Icon name="library" /> {f?.r2 ? t("เปลี่ยนรูป", "Change image") : t(zone.t === "logo" ? "เลือกโลโก้จากคลังรูป" : "เลือกรูปจากคลัง", zone.t === "logo" ? "Pick logo from library" : "Pick from library")}</button>
      )}
      {editable && kind === "sku" && (
        <SkuPicker value={null} placeholder={t("เลือก SKU สินค้า (ใช้รูป SKU)", "Pick a SKU (uses its photo)")}
          onChange={(v) => {
            if (!v) return;
            if (!v.image_key) { toast.error(t(`${v.code} ยังไม่มีรูป — ใส่รูปที่หน้าสินค้าก่อน`, `${v.code} has no photo yet`)); return; }
            setFill({ r2: v.image_key, label: `${v.code} · ${v.name}`, src: { kind: "sku", id: v.id, code: v.code } });
          }} />
      )}
      {editable && kind === "price" && (
        <div className="space-y-1">
          <ParentSkuPicker value={null} disableCreate disabled={priceBusy} placeholder={priceBusy ? t("กำลังดึงราคา…", "Loading price…") : t("เลือก Parent SKU เพื่อดึงราคา", "Pick a Parent SKU to load price")} onChange={(p) => void pickParent(p)} />
          {f?.price != null && lastCompare != null && (
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={f.compare != null} onChange={(e) => setFill({ ...f, compare: e.target.checked ? lastCompare : undefined })} />
              {t(`โชว์ราคาเต็มขีดฆ่า (${baht(lastCompare)})`, `Show struck-through full price (${baht(lastCompare)})`)}
            </label>
          )}
        </div>
      )}
      {editable && kind === "element" && (
        <button type="button" className={BTN} onClick={() => setElOpen(true)}><Icon name="sparkles" /> {f?.r2 ? t("เปลี่ยนป้าย/สติกเกอร์", "Change sticker") : t("ทำป้าย/สติกเกอร์ (AI / Freepik)", "Make sticker (AI / Freepik)")}</button>
      )}
      {editable && (kind === "copy" || kind === "price") && (
        <div className="space-y-1">
          <button type="button" className={BTN} onClick={() => void thinkCopy()} disabled={copyBusy}>
            <Icon name="sparkles" /> {copyBusy ? t("กำลังคิด…", "Thinking…") : t("AI คิดข้อความให้จากรูป", "AI suggest text from image")}
            {!ai.loading && ai.mode !== "api" && <span className="text-[10px] text-slate-500">· {t("โหมด prompt", "prompt mode")}</span>}
          </button>
          {options.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {options.map((s) => (
                <button key={s} type="button" onClick={() => chooseOption(s)} className={`rounded-full border px-2 py-0.5 text-xs ${zone.c === s ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-violet-400"}`}>{s}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {assetOpen && (
        <AssetPicker open typeFilter="image" title={t("เลือกรูปใส่กล่อง", "Pick an image for the box")} favoriteKey={zone.t === "logo" ? "studio-logo" : "studio-zone-image"}
          onClose={() => setAssetOpen(false)}
          onSelect={(a) => { setAssetOpen(false); const x = a[0]; if (x?.r2_key) setFill({ r2: x.r2_key, label: x.title ?? x.file_name, src: { kind: "asset", id: x.id } }); }} />
      )}
      {elOpen && (
        <ElementMaker projectId={projectId} open onClose={() => setElOpen(false)} colors={colors} mood={mood} hint={zone.art || zone.c} zoneType={zone.t} preview={refR2 ? { r2: refR2, box: { x: zone.x, y: zone.y, w: zone.w, h: zone.h } } : null} phone={phone}
          onPick={(it) => setFill({ r2: it.r2_key, label: it.words, src: { kind: it.kind ?? "element", id: it.id } })} />
      )}
      <AiPromptDialog ai={ai} open={promptOpen} title={t("AI คิดข้อความให้จากรูป", "AI suggest text from image")} load={loadPrompt} onClose={() => setPromptOpen(false)}
        onText={(text) => {
          const opts = parseCopyOptions(text);
          if (!opts.length) return t("อ่านคำตอบไม่ออก — วางข้อความทีละบรรทัด", "Could not read the answer — paste one option per line");
          setOptions(opts);
        }} />
    </div>
  );
}
