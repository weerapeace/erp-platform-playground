"use client";

/**
 * ชิ้นย่อยของแผงปั๊มชื่อ / ตั้งค่าสลักชื่อ (components/personalize-editor · ใช้ในไฟล์นั้นเท่านั้น)
 *   - ColorPhotoPage   หน้า "รูปสลัก": การ์ดทุกสี + อัปโหลด/คลังรูป/กลับไปใช้รูปเว็บ (MediaUploadField) + ใช้กับทุกสี + ปุ่มถัดไป
 *   - ColorCompareStrip แถบ "เทียบทุกสี" ใต้รูปใหญ่: รูปเล็กทุกสีพร้อมรอยปั๊มจริง · ✓ ตรงค่าหลัก / ⚠ ต่างจากค่าหลัก · กด = สลับไปสีนั้น
 *   - PzSection        หัวข้อพับ/กางได้ของแผงขวา (เปิดพร้อมกันได้หลายหัวข้อ)
 */
import { memo, useState, type ReactNode } from "react";
import { MediaUploadField } from "@/components/media-upload-field";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { PersonalizeStampSvg } from "@/components/personalize-stamp";
import type { PersonalizeColorPos, PersonalizeEmbossFx, PersonalizeFoilFx } from "@/lib/website-personalize";

export const pzKeyUrl = (key: string, w = 900) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;

export type PzColor = { id: string; label: string; imageKey: string | null; images?: string[] };

/** 📷 หน้า "รูปสลัก" — รูปเว็บมีตัวหนังสือติด (YOUR NAME) = อัปโหลดรูปสะอาดแทน (value.colorImages) */
export function ColorPhotoPage({ colorImages, colors, activeId, onPick, onChange, onNext, wide, layout }: {
  colorImages: Record<string, string>;
  colors: PzColor[];
  activeId: string | null;
  onPick: (id: string) => void;
  onChange: (next: Record<string, string>, msg: string) => void;
  onNext: () => void;
  wide: boolean;
  /** จัดวางเอง: head = หัวเรื่อง · grid = การ์ดทุกสี · side = อัปโหลด/ใช้กับทุกสี/ถัดไป (ไม่ส่ง = จัดแบบเดิม) */
  layout?: (parts: { head: ReactNode; grid: ReactNode; side: ReactNode }) => ReactNode;
}) {
  const t = useT();
  const [allColors, setAllColors] = useState(false);
  const cur = colors.find((c) => c.id === activeId) ?? colors[0];
  if (!cur) return null;
  const own = colorImages[cur.id];
  const count = colors.filter((c) => colorImages[c.id]).length;
  const apply = (key: string | null) => {
    const ids = allColors && colors.length > 1 ? colors.map((c) => c.id) : [cur.id];
    const next = { ...colorImages };
    for (const id of ids) {
      if (key) next[id] = key;
      else delete next[id];
    }
    const many = ids.length > 1;
    onChange(next, key
      ? many ? t(`ใช้รูปสลักนี้กับทุกสี (${ids.length} สี)`, `Engraving photo set for all ${ids.length} colours`) : t(`ตั้งรูปสลักของสี "${cur.label}" แล้ว`, `Engraving photo set for "${cur.label}"`)
      : many ? t("ทุกสีกลับไปใช้รูปเว็บ", "All colours back to web photos") : t(`สี "${cur.label}" กลับไปใช้รูปเว็บ`, `"${cur.label}" back to its web photo`));
  };
  const head = (
    <div className="flex items-center gap-2 flex-wrap">
      <Icon name="photo" className="h-5 w-5 text-violet-600" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-800">{t("รูปสำหรับสลัก (ต่อสี)", "Engraving photo (per colour)")}</p>
        <p className="text-[11px] text-slate-500">{t("รูปเว็บมีตัวหนังสือติด = อัปโหลดรูปสะอาดแทน · ไม่อัปโหลด = ใช้รูปเว็บของสีนั้น", "Web photo has text on it = upload a clean one · no upload = that colour's web photo")}</p>
      </div>
      <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700">{t(`อัปโหลดเอง ${count}/${colors.length} สี`, `Own photo ${count}/${colors.length} colours`)}</span>
    </div>
  );
  const grid = (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2">
      {colors.map((c) => {
        const mine = colorImages[c.id];
        const img = mine ?? c.imageKey;
        const on = c.id === cur.id;
        return (
          <button key={c.id} type="button" onClick={() => onPick(c.id)} className={`rounded-xl border bg-white p-1.5 text-left transition ${on ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-400"}`}>
            <span className="relative block aspect-square overflow-hidden rounded-lg bg-slate-100">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pzKeyUrl(img, 240)} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-slate-300"><Icon name="photo" className="h-6 w-6" /></span>
              )}
              {mine && <span className="absolute left-1 top-1 rounded-full bg-violet-600 px-1.5 py-px text-[10px] text-white">{t("รูปสลัก", "Own")}</span>}
            </span>
            <span className="mt-1 block truncate text-xs text-slate-700">{c.label}</span>
            <span className={`block text-[10px] ${mine ? "text-violet-700" : c.imageKey ? "text-slate-400" : "text-amber-600"}`}>
              {mine ? t("อัปโหลดเอง", "Uploaded") : c.imageKey ? t("รูปเว็บ", "Web photo") : t("ยังไม่มีรูป", "No photo yet")}
            </span>
          </button>
        );
      })}
    </div>
  );
  const side = (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <MediaUploadField
        key={cur.id}
        label={t(`รูปสลักของสี "${cur.label}"`, `Engraving photo for "${cur.label}"`)}
        value={own ? { kind: "image", key: own } : null}
        onChange={(m) => apply(m?.key ?? null)}
        allowVideo={false}
        folder="storefront-products"
        previewRatio="1 / 1"
        removeLabel={t("กลับไปใช้รูปเว็บ", "Back to web photo")}
        pickerZIndex={90}
        hint={t(
          "ว่าง = ใช้รูปเว็บของสีนี้ · อัปโหลดแล้วเข้าไปเป็นตัวเลือกในช่องรูปฉากด้วย · ใช้ทั้งงานสลักและเว็บร้าน (มีผลเมื่อกดบันทึก)",
          "Empty = this colour's web photo · uploads also appear in the scene photo list · used for engraving jobs and the web shop (applies on save)",
        )}
      />
      {colors.length > 1 && (
        <label className="flex items-start gap-2 text-[11px] text-slate-600">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-violet-600" checked={allColors} onChange={(e) => setAllColors(e.target.checked)} />
          <span>
            {t("ใช้กับทุกสี", "Use for all colours")}
            <span className="block text-slate-400">{t("ติ๊กแล้วอัปโหลด/เลือก/เอาออก = ทำกับทุกสีของรุ่นนี้ (รุ่นที่บางสีไม่มีรูป)", "When ticked, upload/pick/remove applies to every colour (for models missing colour photos)")}</span>
          </span>
        </label>
      )}
      <button type="button" onClick={onNext} className="flex h-9 w-full items-center justify-center gap-1 rounded-lg bg-orange-500 text-sm font-medium text-white hover:bg-orange-600">
        {t("ถัดไป: จัดแต่ง", "Next: Arrange")}
        <Icon name="chevron-right" className="h-4 w-4" />
      </button>
    </div>
  );
  if (layout) return <>{layout({ head, grid, side })}</>;
  return (
    <div className="space-y-3">
      {head}
      <div className={wide ? "grid grid-cols-[minmax(0,1fr)_minmax(280px,340px)] items-start gap-4" : "space-y-3"}>
        {grid}
        {side}
      </div>
    </div>
  );
}

export type PzCompareTile = {
  id: string | null;
  label: string;
  imageKey: string | null;
  positions: PersonalizeColorPos[];
  embossFx: PersonalizeEmbossFx;
  foil: PersonalizeFoilFx | null;
  /** main = ค่าหลัก · same = ตรงค่าหลัก · diff = ตำแหน่งต่างจากค่าหลัก · null = ไม่เทียบ (ฉากเพิ่ม) */
  status: "main" | "same" | "diff" | null;
  /** ฉากนี้ไม่โชว์กับสีนี้ */
  hidden?: boolean;
};

const TILE_W = 92;
function CompareTile({ tile, on, onPick, text, letterSpacing }: { tile: PzCompareTile; on: boolean; onPick: () => void; text: string; letterSpacing: number }) {
  const t = useT();
  const [ratio, setRatio] = useState(1);
  const h = Math.round(TILE_W * Math.min(1.6, Math.max(0.5, ratio)));
  const tip = tile.status === "diff"
    ? t("ตำแหน่งต่างจากค่าหลัก", "Position differs from main")
    : tile.status === "same" ? t("ตรงกับค่าหลัก", "Matches main") : undefined;
  return (
    <button type="button" onClick={onPick} title={tip} className={`shrink-0 rounded-lg border bg-white p-1 text-left ${on ? "border-orange-500 ring-2 ring-orange-200" : "border-slate-200 hover:border-slate-400"} ${tile.hidden ? "opacity-40" : ""}`}>
      <span className="relative block overflow-hidden rounded bg-slate-100" style={{ width: TILE_W, height: h }}>
        {tile.imageKey ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pzKeyUrl(tile.imageKey, 200)}
            alt=""
            className="block h-full w-full object-fill"
            ref={(el) => { if (el?.complete && el.naturalWidth) { const r = el.naturalHeight / el.naturalWidth; setRatio((o) => (Math.abs(o - r) < 1e-6 ? o : r)); } }}
            onLoad={(e) => { const el = e.currentTarget; if (el.naturalWidth) setRatio(el.naturalHeight / el.naturalWidth); }}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-slate-300"><Icon name="photo" className="h-5 w-5" /></span>
        )}
        {tile.imageKey && !tile.hidden && (
          <PersonalizeStampSvg w={TILE_W} h={h} positions={tile.positions} text={text} letterSpacing={letterSpacing} embossFx={tile.embossFx} foil={tile.foil} />
        )}
      </span>
      <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-600" style={{ maxWidth: TILE_W }}>
        {tile.status === "main" && <Icon name="star" className="h-3 w-3 shrink-0 text-amber-500" />}
        {tile.status === "same" && <Icon name="check" className="h-3 w-3 shrink-0 text-emerald-600" />}
        {tile.status === "diff" && <Icon name="alert-triangle" className="h-3 w-3 shrink-0 text-amber-600" />}
        <span className="truncate">{tile.label}</span>
      </span>
    </button>
  );
}

/** 🎨 เทียบทุกสี — รูปเล็กทุกสีพร้อมรอยปั๊ม (ค่าที่ใช้จริงของแต่ละสี) · memo: ส่งค่าเดิม (tiles ชุดเดิม + onPick คงที่) = ไม่วาดใหม่ */
export const ColorCompareStrip = memo(function ColorCompareStrip({ tiles, activeId, onPick, text, letterSpacing, sceneMode, wrap = false }: {
  tiles: PzCompareTile[];
  activeId: string | null;
  onPick: (id: string | null) => void;
  text: string;
  letterSpacing: number;
  /** กำลังดูฉากเพิ่ม (ตำแหน่งใช้ร่วมทุกสี → ไม่มี ✓/⚠) */
  sceneMode: boolean;
  /** true = เรียงหลายแถว (รายการสีในแผงขวา) · false = แถวเดียวเลื่อนข้าง */
  wrap?: boolean;
}) {
  const t = useT();
  const diff = tiles.filter((x) => x.status === "diff").length;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
        <span className="font-medium text-slate-700">{wrap ? t("สีทั้งหมด", "Colours") : t("เทียบทุกสี", "All colours")}</span>
        {sceneMode ? (
          <span>{t("ฉากนี้ใช้ตำแหน่งเดียวกันทุกสี", "This scene shares one position for every colour")}</span>
        ) : (
          <>
            <span className="inline-flex items-center gap-0.5"><Icon name="check" className="h-3 w-3 text-emerald-600" />{t("ตรงค่าหลัก", "matches main")}</span>
            <span className="inline-flex items-center gap-0.5"><Icon name="alert-triangle" className="h-3 w-3 text-amber-600" />{t("ต่างจากค่าหลัก", "differs from main")}</span>
            {diff > 0 && <span className="rounded-full bg-amber-50 px-1.5 text-amber-700">{t(`${diff} สีต่าง`, `${diff} differ`)}</span>}
          </>
        )}
        <span className="ml-auto text-slate-400">{t("กดรูป = สลับไปสีนั้น", "Click = switch to that colour")}</span>
      </div>
      <div className={wrap ? "flex flex-wrap gap-1.5" : "flex gap-1.5 overflow-x-auto pb-1"}>
        {tiles.map((tile) => (
          <CompareTile key={tile.id ?? "main"} tile={tile} on={tile.id === activeId} onPick={() => onPick(tile.id)} text={text} letterSpacing={letterSpacing} />
        ))}
      </div>
    </div>
  );
});

/** หัวข้อพับ/กางได้ของแผงขวา */
export function PzSection({ id, title, icon, open, onToggle, badge, kbd, children }: {
  id?: string;
  title: string;
  icon: string;
  open: boolean;
  onToggle: () => void;
  badge?: ReactNode;
  /** เลขปุ่มลัด เช่น "2" = Alt+2 (โชว์เป็นป้ายเล็ก) */
  kbd?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-2 rounded-xl border border-slate-200 bg-white">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-xl">
        <Icon name={open ? "chevron-down" : "chevron-right"} className="h-4 w-4 text-slate-400" />
        <Icon name={icon} className="h-4 w-4 text-slate-500" />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {badge}
        {kbd && <kbd className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1 font-sans text-[10px] font-normal text-slate-400">Alt+{kbd}</kbd>}
      </button>
      {open && <div className="border-t border-slate-100 p-3">{children}</div>}
    </section>
  );
}
