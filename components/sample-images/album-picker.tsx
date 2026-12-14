"use client";
/**
 * SampleAlbumPickerModal — หน้าต่างเลือกอัลบั้ม SAMPLE แบบ "มีรูปปก" (ของกลางของหน้า SAMPLE Images · 2026-11-17)
 * ใช้ที่: ย้าย/คัดลอกรูปไปอัลบั้ม · ใส่อัลบั้มที่มีอยู่แล้ว · เปิดอัลบั้มฝั่งขวา · เชื่อมใบงานออกแบบกับอัลบั้ม (2 จุด)
 * - การ์ด = ปก AlbumCover + ชื่อ (หรือเส้นทาง) + จำนวนรูป + สินค้าที่เชื่อม
 * - ช่องค้น (ชื่อ / รหัสสินค้า · albumMatches) · ค้น = ค้นทุกอัลบั้มใน albums เสมอ
 * - initial = ชุดที่โชว์ตอนยังไม่ค้น (เช่น แบรนด์ของใบงาน) → มีชิป "<initialLabel> / ทั้งหมด" ให้สลับ ไม่ซ่อนเงียบ ๆ
 * - ชิปวันที่ (ทุกวัน · วันนี้ · 7 วัน · เดือนนี้ — เวลาไทย) · ชิป "ซ่อนอัลบั้มว่าง" (โชว์เมื่อมีอัลบั้มว่าง · hideEmptyDefault)
 * - priorityCodes = รหัสสินค้าของงาน → อัลบั้มที่มีสินค้าเดียวกันขึ้นก่อน (ที่เหลือคงลำดับที่ส่งมา = ใหม่สุดก่อน)
 * - แบ่งหน้า 20 อัลบั้ม (Pager กลาง แบบเลขหน้า) · ขนาดการ์ด −/+ และ Ctrl+ลูกกลิ้ง จำรายคน (gallery-columns)
 *   (เจ้าของสั่ง 2026-12-14: เดิมโชว์ 150 อัลบั้มแรก ที่เหลือหายจนกว่าจะค้น)
 * extra = ปุ่มพิเศษเหนือกริด (เช่น "ชั้นบนสุด" / "อัลบั้มใหม่ในอัลบั้มนี้")
 * ไม่ทำ: ย้าย/บันทึกเอง — ส่งอัลบั้มที่เลือกกลับทาง onPick
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { AlbumCover } from "@/components/album-cover";
import { Pager } from "@/components/pager";
import { CardGrid, GalleryColumnsControl, GALLERY_LABEL, useGalleryColumns } from "@/components/gallery-columns";
import { albumFullName, albumInRange, albumMatches, priorityFirst, productLinkLabel, type AlbumDateRange as DateRange, type SampleAlbum } from "@/lib/sample-images";

const PAGE_SIZE = 20;

export function SampleAlbumPickerModal({ open, onClose, title, description, albums, initial, initialLabel, labelOf, brandName, onPick, extra, busy, priorityCodes, hideEmptyDefault = false }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** อัลบั้มที่เลือกได้ทั้งหมด (ใช้ตอนค้น และชิป "ทั้งหมด") */
  albums: readonly SampleAlbum[];
  /** โชว์ตอนยังไม่พิมพ์ค้น (ไม่ส่ง = albums) — มีชิปสลับไป "ทั้งหมด" ให้เอง */
  initial?: readonly SampleAlbum[];
  /** ชื่อชิปของชุด initial (ไม่ส่ง = "ที่แนะนำ") */
  initialLabel?: string;
  /** ชื่อบนการ์ด (เช่น เส้นทาง "Good Goods · 13 พ.ย. › Product 019") · ไม่ส่ง = ชื่ออัลบั้ม */
  labelOf?: (a: SampleAlbum) => string;
  brandName?: string | null;
  onPick: (a: SampleAlbum) => void;
  extra?: ReactNode;
  busy?: boolean;
  /** รหัสสินค้าของงาน (Parent/SKU) → อัลบั้มที่มีสินค้าเดียวกันขึ้นก่อน */
  priorityCodes?: readonly string[];
  /** เริ่มต้นซ่อนอัลบั้มที่ไม่มีรูป (กดชิปโชว์ได้) */
  hideEmptyDefault?: boolean;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"initial" | "all">("initial");
  const [range, setRange] = useState<DateRange>("all");
  const [hideEmpty, setHideEmpty] = useState(hideEmptyDefault);
  const [page, setPage] = useState(0);
  const gallery = useGalleryColumns("sample-album-picker", 5, "0.625rem", { enabled: open });

  const hasInitial = !!initial && initial.length !== albums.length;
  const query = q.trim();
  const base = query || !hasInitial || scope === "all" ? albums : initial!;
  const searched = useMemo(() => {
    if (!open) return [];
    if (!query) return base;
    const ql = query.toLowerCase();
    return base.filter((a) => albumMatches(a, query, brandName) || (labelOf ? labelOf(a).toLowerCase().includes(ql) : false));
  }, [open, query, base, brandName, labelOf]);
  const emptyCount = useMemo(() => searched.filter((a) => !(a.deep?.photos ?? 0)).length, [searched]);
  const list = useMemo(() => priorityFirst(
    searched.filter((a) => albumInRange(a.created_at, range) && (!hideEmpty || (a.deep?.photos ?? 0) > 0)),
    priorityCodes), [searched, range, hideEmpty, priorityCodes]);
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const curPage = Math.min(page, pageCount - 1);
  const shown = list.slice(curPage * PAGE_SIZE, (curPage + 1) * PAGE_SIZE);
  useEffect(() => { setPage(0); }, [query, scope, range, hideEmpty]);

  const close = () => { setQ(""); setPage(0); onClose(); };
  const chip = (on: boolean) => `h-7 rounded-full border px-2.5 text-[12px] transition ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const ranges: { key: DateRange; label: string }[] = [
    { key: "all", label: t("ทุกวัน", "Any date") }, { key: "today", label: t("วันนี้", "Today") },
    { key: "7d", label: t("7 วัน", "7 days") }, { key: "month", label: t("เดือนนี้", "This month") },
  ];
  const filtered = range !== "all" || (hideEmpty && emptyCount > 0);

  return (
    <ERPModal open={open} onClose={close} size="xl" storageKey="sample-album-picker" title={title} description={description}>
      <div className="space-y-2.5">
        <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder={t("ค้นชื่ออัลบั้ม / รหัสสินค้า…", "Search album / product code…")}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-violet-400 focus:outline-none" />
        <div className="flex flex-wrap items-center gap-1.5">
          {hasInitial && !query && (<>
            <button type="button" className={chip(scope === "initial")} onClick={() => setScope("initial")}>{initialLabel ?? t("ที่แนะนำ", "Suggested")} <span className="text-slate-400">{initial!.length}</span></button>
            <button type="button" className={chip(scope === "all")} onClick={() => setScope("all")}>{t("ทั้งหมด", "All")} <span className="text-slate-400">{albums.length}</span></button>
            <span className="mx-0.5 h-4 w-px bg-slate-200" />
          </>)}
          {ranges.map((r) => <button key={r.key} type="button" className={chip(range === r.key)} onClick={() => setRange(r.key)}>{r.label}</button>)}
          {emptyCount > 0 && (<>
            <span className="mx-0.5 h-4 w-px bg-slate-200" />
            <button type="button" className={chip(hideEmpty)} onClick={() => setHideEmpty((v) => !v)} title={t("อัลบั้มที่ยังไม่มีรูป", "Albums with no photos")}>
              {hideEmpty ? t(`ซ่อนอัลบั้มว่าง (${emptyCount})`, `Hiding ${emptyCount} empty`) : t(`โชว์อัลบั้มว่าง (${emptyCount})`, `Showing ${emptyCount} empty`)}
            </button>
          </>)}
          <div className="ml-auto"><GalleryColumnsControl as="stepper" cols={gallery.cols} onChange={gallery.setCols} options={gallery.options} /></div>
        </div>
        {extra && <div className="flex flex-wrap gap-1.5">{extra}</div>}
        {priorityCodes?.length ? <p className="text-[11px] text-violet-700">{t(`อัลบั้มของสินค้าในงานนี้ (${priorityCodes.join(", ")}) ขึ้นก่อน`, `Albums of ${priorityCodes.join(", ")} come first`)}</p> : null}
        <CardGrid gallery={gallery} isEmpty={list.length === 0} className="max-h-[58vh] overflow-y-auto p-0.5"
          empty={<p className="py-8 text-center text-[13px] text-slate-400">{query ? t("ไม่พบอัลบั้มที่ตรงคำค้น", "No matching albums") : filtered ? t("ไม่มีอัลบั้มในตัวกรองนี้ — ลองเปลี่ยนวัน หรือโชว์อัลบั้มว่าง", "No albums for this filter") : t("ยังไม่มีอัลบั้มให้เลือก", "No albums yet")}</p>}>
          {shown.map((a) => {
            const link = productLinkLabel(a);
            const name = labelOf ? labelOf(a) : albumFullName(a, brandName);
            return (
              <button key={a.id} type="button" disabled={busy} title={name} onClick={() => { setQ(""); onPick(a); }}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-violet-400 hover:shadow-md disabled:opacity-60">
                <AlbumCover keys={a.preview_keys ?? []} total={a.deep?.photos} />
                <div className={`space-y-0.5 p-2 ${GALLERY_LABEL}`}>
                  <div className="line-clamp-2 text-[12.5px] font-medium leading-snug text-slate-800">{name}</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{t(`${a.deep?.photos ?? 0} รูป`, `${a.deep?.photos ?? 0} photos`)}</span>
                    {link && <span className="max-w-full truncate rounded-full bg-violet-100 px-1.5 text-violet-800">{link}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </CardGrid>
        <Pager numbers page={curPage} pageSize={PAGE_SIZE} total={list.length} onPage={setPage} unitLabel={t("อัลบั้ม", "albums")} hideWhenSingle />
      </div>
    </ERPModal>
  );
}
