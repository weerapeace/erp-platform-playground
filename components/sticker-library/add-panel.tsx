"use client";
// เพิ่มสติกเกอร์เข้าคลังกลาง: โยน PNG / SVG / Lottie → แยกประเภทให้เอง · ตั้งชื่อ หมวด แบรนด์ · เตือนไฟล์ซ้ำ
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useFileDrop } from "@/components/file-drop";
import { STICKER_CATEGORIES, type StickerRow } from "@/lib/stickers";
import { guessCategory } from "@/lib/creative-studio-elements";
import { STICKER_ACCEPT, prepareSticker, send, uploadSticker, type AddResult, type PreparedSticker } from "./render";
import { CHECKER } from "./art";
import { INPUT, type Brand } from "./shared";

type Item = PreparedSticker & { id: number; name_en: string; category: string; dup: AddResult | null };
let seq = 0;

export function StickerAddPanel({ page, brands, defaultBrand, onAdded, onUseExisting, onClose }: {
  page: string; brands: Brand[]; defaultBrand: string; onAdded: (rows: StickerRow[]) => void; onUseExisting: (row: StickerRow) => void; onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [brand, setBrand] = useState(defaultBrand);
  const [busy, setBusy] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const patch = (id: number, p: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const take = async (files: File[]) => {
    setBusy(t("กำลังอ่านไฟล์…", "Reading files…"));
    for (const f of files.slice(0, 30)) {
      try {
        const p = await prepareSticker(f);
        urls.current.push(p.url);
        setItems((l) => [...l, { ...p, id: ++seq, name_en: "", category: guessCategory(p.name) ?? "other", dup: null }]);
      } catch (e) { toast.error(`${f.name}: ${(e as Error).message}`); }
    }
    setBusy(null);
  };
  const drop = useFileDrop((files) => void take(files), { disabled: !!busy, paste: true });

  const save = async (list: Item[], force = false) => {
    if (list.some((x) => !x.name.trim())) { toast.error(t("ใส่ชื่อให้ครบก่อน", "Give every sticker a name")); return; }
    const ok: StickerRow[] = [], okIds: number[] = [];
    for (const [i, x] of list.entries()) {
      setBusy(t(`กำลังเพิ่ม ${i + 1}/${list.length}…`, `Adding ${i + 1}/${list.length}…`));
      try {
        const r = await uploadSticker(x, { name: x.name, name_en: x.name_en, category: x.category, brand_id: brand || null, origin_page: page, force });
        if (r.row) { ok.push(r.row); okIds.push(x.id); } else patch(x.id, { dup: r });
      } catch (e) { toast.error(`${x.name}: ${(e as Error).message}`); }
    }
    setBusy(null);
    if (ok.length) { setItems((l) => l.filter((x) => !okIds.includes(x.id))); onAdded(ok); }
  };
  /** ใช้อันเดิม: เป็นสติกเกอร์อยู่แล้ว = เปิดชิ้นนั้น · เป็นแค่ไฟล์ในคลัง = ทำเป็นสติกเกอร์โดยไม่อัปซ้ำ */
  const pickOld = async (x: Item) => {
    if (!x.dup) return;
    try {
      const row = x.dup.duplicate ?? ((await send("/api/stickers", "POST", { asset_id: x.dup.library?.id, category: x.category, name_en: x.name_en, origin_page: page })).data as StickerRow | null);
      setItems((l) => l.filter((y) => y.id !== x.id));
      if (row) onUseExisting(row);
    } catch (e) { toast.error((e as Error).message); }
  };
  const fresh = items.filter((x) => !x.dup);

  return (
    <div className="mb-3 space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-3 text-[13px]">
      <div className="flex items-center gap-2">
        <b className="font-medium text-slate-700">{t("เพิ่มเข้าคลังกลาง", "Add to the shared library")}</b>
        <button type="button" onClick={onClose} disabled={!!busy} aria-label={t("ปิด", "Close")} className="ml-auto grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-white"><Icon name="x" /></button>
      </div>
      <div {...drop.zone("add")} className={`rounded-lg border-2 border-dashed p-4 text-center ${drop.over === "add" ? "border-violet-500 bg-violet-50" : "border-slate-300 bg-white"}`}>
        <p className="text-slate-700">{busy ?? t("วางไฟล์ PNG · SVG · Lottie ที่นี่", "Drop PNG, SVG or Lottie files here")}</p>
        <p className="mb-2 text-[12px] text-slate-500">{t("ระบบแยกประเภทไฟล์ให้เอง · กด Ctrl+V ได้", "File types are detected for you · Ctrl+V works")}</p>
        <button type="button" disabled={!!busy} onClick={() => input.current?.click()} className="h-9 rounded-md border border-slate-300 bg-white px-3 hover:bg-slate-50 disabled:opacity-50">{t("เลือกไฟล์", "Choose files")}</button>
        <input ref={input} type="file" multiple hidden accept={STICKER_ACCEPT} onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) void take(f); }} />
      </div>
      {items.map((x) => (
        <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={x.url} alt="" className={`h-14 w-14 rounded object-contain ${CHECKER}`} />
          <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-600">{x.kind}</span>
          <input value={x.name} maxLength={120} onChange={(e) => patch(x.id, { name: e.target.value })} aria-label={t("ชื่อ", "Name")} placeholder={t("ชื่อ", "Name")} className={`${INPUT} min-w-[110px] flex-1`} />
          <input value={x.name_en} maxLength={120} onChange={(e) => patch(x.id, { name_en: e.target.value })} aria-label={t("ชื่ออังกฤษ", "English name")} placeholder={t("ชื่ออังกฤษ", "English name")} className={`${INPUT} min-w-[110px] flex-1`} />
          <select value={x.category} onChange={(e) => patch(x.id, { category: e.target.value })} aria-label={t("หมวด", "Category")} className={INPUT}>
            {STICKER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{t(c.th, c.en)}</option>)}
          </select>
          <button type="button" disabled={!!busy} onClick={() => setItems((l) => l.filter((y) => y.id !== x.id))} aria-label={t("เอาออก", "Remove")} className="grid h-9 w-9 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" /></button>
          {x.dup && (
            <div className="flex basis-full flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2 py-1.5 text-amber-800">
              <span className="min-w-0 flex-1">{t(`มีไฟล์นี้ในคลังแล้ว: “${x.dup.duplicate?.asset.title ?? x.dup.library?.title ?? ""}”`, `Already in the library: “${x.dup.duplicate?.name_en || x.dup.duplicate?.asset.title || x.dup.library?.title || ""}”`)}</span>
              <button type="button" disabled={!!busy} onClick={() => void pickOld(x)} className="h-8 rounded-md bg-amber-600 px-3 text-white hover:bg-amber-700">{t("ใช้อันเดิม", "Use the existing one")}</button>
              <button type="button" disabled={!!busy} onClick={() => void save([x], true)} className="h-8 rounded-md border border-amber-300 bg-white px-3">{t("เพิ่มซ้ำอยู่ดี", "Add anyway")}</button>
            </div>
          )}
        </div>
      ))}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label={t("แบรนด์", "Brand")} className={INPUT}>
            <option value="">{t("ไม่ระบุแบรนด์", "No brand")}</option>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button type="button" disabled={!!busy || !fresh.length} onClick={() => void save(fresh)} className="ml-auto h-9 rounded-md bg-violet-600 px-4 font-medium text-white hover:bg-violet-700 disabled:opacity-50">{t(`เพิ่ม ${fresh.length} ชิ้น`, `Add ${fresh.length}`)}</button>
        </div>
      )}
    </div>
  );
}
