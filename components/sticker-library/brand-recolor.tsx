"use client";
// เปลี่ยนสีทั้งชุดตามแบรนด์ (ข้อเสนอ 2): ดูตัวอย่างก่อน → บันทึกเป็น "ชุดสี" ของแต่ละชิ้น · ต้นฉบับไม่เปลี่ยน · ย้อนกลับได้
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { ColorInput } from "@/components/color-picker";
import { brandColorMap, type StickerRow } from "@/lib/stickers";
import { CHECKER, StickerArtView } from "./art";
import { loadArt, send, type ColorMap } from "./render";
import type { Brand } from "./shared";
import { tr } from "@/lib/lang";

export function BrandRecolorModal({ rows, brands, zIndex, onClose, onSaved }: { rows: StickerRow[]; brands: Brand[]; zIndex?: number; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const usable = useMemo(() => brands.filter((b) => b.color && /^#[0-9a-f]{6}$/i.test(b.color)), [brands]);
  const [brandId, setBrandId] = useState("");
  const [color, setColor] = useState("#ff70e5");
  const [colors, setColors] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!brandId && usable[0]) { setBrandId(usable[0].id); setColor(usable[0].color!); } }, [usable, brandId]);
  // PNG อย่างเดียว = เปลี่ยนทีละสีไม่ได้ → ข้าม (ทาทับทั้งชิ้นรายละเอียดหาย)
  const can = useMemo(() => rows.filter((s) => s.has_svg), [rows]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const m = new Map<string, string[]>();
      for (let i = 0; i < can.length && live; i += 8)
        await Promise.all(can.slice(i, i + 8).map((s) => loadArt(s).then((a) => m.set(s.id, a.colors)).catch(() => {})));
      if (live) { setColors(m); setLoading(false); }
    })();
    return () => { live = false; };
  }, [can]);
  const maps = useMemo(() => new Map<string, ColorMap>([...colors].map(([id, c]) => [id, brandColorMap(c, color)])), [colors, color]);
  const items = can.filter((s) => Object.keys(maps.get(s.id) ?? {}).length).map((s) => ({ id: s.id, map: maps.get(s.id)! }));
  const brand = usable.find((b) => b.id === brandId && b.color === color);

  const save = async () => {
    setBusy(true);
    try {
      const name = brand ? tr(`สี ${brand.name}`, `${brand.name} colour`) : tr(`สี ${color}`, `Colour ${color}`), name_en = brand ? `${brand.name} colours` : `Colour ${color}`;
      const j = await send("/api/stickers/palettes", "POST", { name, name_en, items });
      const r = j.data as { done: { id: string; palette_id: string }[]; failed: string[] };
      if (r.failed.length) toast.warning(t(`บันทึกไม่ได้ ${r.failed.length} ชิ้น (อาจเก็บชุดสีเต็มแล้ว)`, `${r.failed.length} could not be saved (colour sets may be full)`));
      if (r.done.length) toast.undo(t(`เก็บชุดสีให้ ${r.done.length} ชิ้นแล้ว`, `Saved a colour set on ${r.done.length} stickers`), async () => {
        try { await send("/api/stickers/palettes", "DELETE", { items: r.done }); onSaved(); } catch (e) { toast.error((e as Error).message); }
      });
      onSaved(); onClose();
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  };
  return (
    <ERPModal open onClose={busy ? () => {} : onClose} size="lg" zIndex={zIndex} storageKey="sticker-brand-recolor"
      title={t(`เปลี่ยนสีทั้งชุด ${rows.length} ชิ้น`, `Recolour ${rows.length} stickers`)}
      description={t("ต้นฉบับไม่เปลี่ยน — เก็บเป็นชุดสีเพิ่มให้แต่ละชิ้น", "Originals stay the same — each sticker gets an extra colour set")}
      footer={<>
        <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={busy || loading || !items.length} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t(`บันทึกชุดสี ${items.length} ชิ้น`, `Save colour set (${items.length})`)}</button>
      </>}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {usable.map((b) => (
            <button key={b.id} type="button" aria-pressed={brand?.id === b.id} onClick={() => { setBrandId(b.id); setColor(b.color!); }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] ${brand?.id === b.id ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: b.color! }} />{b.name}
            </button>
          ))}
          <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-500">{t("หรือสีอื่น", "or another colour")} <ColorInput value={color} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) setColor(v.toLowerCase()); }} /></span>
        </div>
        {can.length < rows.length && <p className="rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-800">{t(`ข้าม ${rows.length - can.length} ชิ้นที่มีแต่รูป PNG — เปลี่ยนทีละสีไม่ได้`, `Skipping ${rows.length - can.length} PNG-only stickers — they can't be recoloured per colour`)}</p>}
        {loading ? <p className="py-10 text-center text-slate-400">{t("กำลังโหลดตัวอย่าง…", "Loading previews…")}</p> : (
          <div className="grid max-h-[50vh] grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2 overflow-auto pr-1">
            {can.map((s) => <div key={s.id} className={`rounded-lg border border-slate-200 p-1 ${CHECKER}`}><StickerArtView s={s} map={maps.get(s.id)} motion={false} /></div>)}
          </div>
        )}
      </div>
    </ERPModal>
  );
}
