"use client";
/**
 * ขั้น "ตรวจก่อนลง" แบบปฏิทิน — วางแผนแบบ Mass (เจ้าของเลือก 2026-12-15 ข้อ 2 ปฏิทิน/ตาราง · 3 ลากย้ายวัน · C3 แนบรูป/เปลี่ยนสินค้าต่อโพสต์)
 *   ของกลาง: ScheduleBoard (ลากการ์ดย้ายวัน · กดการ์ด = ป๊อปแก้โพสต์) · ImageDropBox + useUploadResize + uploadImagesWithDupCheck (แนบรูป)
 *   แก้ได้ทุกช่องที่ร่างมา · ยังไม่บันทึกจนกด "ลงปฏิทิน" (ย้อน = ปุ่มย้อนทั้งชุดหลังลง)
 */
import { useState } from "react";
import { ScheduleBoard } from "@/components/schedule-board";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { ImageDropBox, useUploadResize, resizeAndCap } from "@/components/upload-resize";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { r2ImageUrl } from "@/lib/r2-image";
import { postLevel, type MassPost, type MassProduct } from "@/lib/marketing/mass-plan";
import type { MarketingSkuLabel } from "@/lib/marketing/sku-list";
import { platformMeta } from "../use-options";

export const MASS_POST_PHOTOS_MAX = 10;

/** อัปรูปของแผน Mass (ย่อตามกฎจุด content_plan_photos · ตรวจรูปซ้ำในคลัง) — ใช้ทั้งรูปต่อโพสต์และแผ่นรวมรูป */
export function useMassPhotoUpload() {
  const t = useT();
  const toast = useToast();
  const rz = useUploadResize("content_plan_photos", { fallbackPx: 1600 });
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<UploadProgressState | null>(null);
  const upload = async (files: File[], room: number): Promise<{ key: string; name: string }[]> => {
    const use = files.filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, room));
    if (!use.length) return [];
    const d = await rz.resolve();
    if (!d) return [];
    setBusy(true);
    const failed = new Set<File>();
    try {
      const r = await uploadImagesWithDupCheck(use, {
        folder: "creative-content", target: t("รูปของแผน (วางแผนแบบ Mass)", "Plan photos (mass plan)"),
        prepare: async (f) => (await resizeAndCap(f, d, "long")).file,
        onError: (f, e) => { failed.add(f); toast.error(`${f.name}: ${e.message}`); },
        onProgress: setProg,
      });
      if (!r) return [];
      return use.map((f, i) => ({ f, key: r.keys[i] })).filter((x) => x.key && !failed.has(x.f)).map((x) => ({ key: x.key, name: x.f.name }));
    } finally { setBusy(false); setProg(null); }
  };
  return { rz, upload, busy, prog };
}

export function MassReviewBoard({ posts, pillars, products, labelOf, trends, onPatch, onPickProducts, skipDays, onMoveOffSkip }: {
  /** วันที่ตั้งว่าไม่ลง — โพสต์ที่ตกวันนี้มีปุ่มย้าย */
  skipDays: ReadonlySet<string>;
  onMoveOffSkip: (key: string) => void;
  /** เทรนด์จากบอร์ด (T2: กดใส่ช่องเทรนด์คลิกเดียว) */
  trends: { title: string; summary: string | null }[];
  posts: MassPost[];
  pillars: MarketingSkuLabel[];
  products: MassProduct[];
  labelOf: (code: string) => string;
  /** แก้โพสต์ (recheck = ตรวจวันชน/วันผ่านใหม่) */
  onPatch: (key: string, patch: Partial<MassPost>, recheck?: boolean) => void;
  /** เปิดป๊อปเลือกสินค้าเพิ่ม (ของกลาง MarketingSkuPickerModal ในป๊อปหลัก) ให้โพสต์นี้ */
  onPickProducts: (key: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const up = useMassPhotoUpload();
  const rz = up.rz, prog = up.prog;
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const first = [...posts].map((p) => p.date).filter(Boolean).sort()[0];

  const upload = async (p: MassPost, files: File[]) => {
    const room = MASS_POST_PHOTOS_MAX - (p.photos?.length ?? 0);
    if (room <= 0) { toast.warning(t(`แนบได้ไม่เกิน ${MASS_POST_PHOTOS_MAX} รูปต่อโพสต์`, `Max ${MASS_POST_PHOTOS_MAX} photos per post`)); return; }
    setBusyKey(p.key);
    try {
      const got = await up.upload(files, room);
      const have = new Set((p.photos ?? []).map((x) => x.key));
      const add = got.filter((x) => !have.has(x.key));
      if (add.length) onPatch(p.key, { photos: [...(p.photos ?? []), ...add] });
    } finally { setBusyKey(null); }
  };
  const removePhoto = (p: MassPost, key: string) => {
    const before = p.photos ?? [];
    onPatch(p.key, { photos: before.filter((x) => x.key !== key) });
    toast.undo(t("เอารูปออกแล้ว", "Photo removed"), () => onPatch(p.key, { photos: before }));
  };

  const chip = (p: MassPost) => {
    const lv = postLevel(p);
    return (
      <span className={`flex min-w-0 items-center gap-1 truncate rounded px-1 text-[11px] ${!p.include || p.blocked ? "opacity-40 line-through" : lv === "warn" ? "bg-amber-50 text-amber-800" : lv === "error" ? "bg-red-50 text-red-700" : "bg-violet-50 text-violet-800"}`}>
        {p.captions.slice(0, 3).map((c) => <PlatformIcon key={c.platform} code={c.platform} iconKey={platformMeta(c.platform)?.icon_key ?? null} size={10} />)}
        {p.trendSlot && <Icon name="hot" />}
        {!!p.photos?.length && <Icon name="image" />}
        <span className="truncate">{p.time} {p.title}</span>
      </span>
    );
  };

  const editor = (p: MassPost, close: () => void) => (
    <div className="w-[min(92vw,22rem)] space-y-2.5 p-1 text-sm">
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" checked={p.include && !p.blocked} disabled={p.blocked} onChange={(e) => onPatch(p.key, { include: e.target.checked })} className="h-4 w-4 accent-violet-600" />
          {t("ลงโพสต์นี้", "Include")}
        </label>
        <button type="button" onClick={close} className="ml-auto text-xs text-slate-500 hover:text-slate-800">{t("ปิด", "Close")}</button>
      </div>
      {p.trendSlot && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2">
          <div className="mb-1 text-[11px] text-amber-800"><Icon name="hot" /> {t("ช่องเทรนด์ — กดเทรนด์เพื่อใส่ (คลิกเดียว)", "Trend slot — click a trend to fill")}</div>
          {trends.length ? (
            <div className="flex flex-wrap gap-1">
              {trends.slice(0, 12).map((tr) => (
                <button key={tr.title} type="button" title={tr.summary ?? undefined}
                  onClick={() => onPatch(p.key, { title: tr.title, trend: tr.title, captions: p.captions.map((c) => ({ ...c, idea: c.idea || (tr.summary ?? "") })) }, true)}
                  className={`h-6 rounded-full border px-2 text-[11px] ${p.trend === tr.title ? "border-amber-400 bg-white text-amber-900" : "border-amber-200 bg-white/60 text-amber-800 hover:bg-white"}`}>{tr.title}</button>
              ))}
            </div>
          ) : <div className="text-[11px] text-amber-700">{t("ยังไม่มีบอร์ดเทรนด์ช่วงนี้ — ลงเป็นช่องว่างไว้ก่อน แล้วเติมในการ์ดทีหลัง", "No trends yet — keep it empty and fill later")} · <a href="/tasks/trends" target="_blank" rel="noreferrer" className="underline">{t("เพิ่มเทรนด์", "Add trends")}</a></div>}
        </div>
      )}
      <input value={p.title} onChange={(e) => onPatch(p.key, { title: e.target.value }, true)} className="h-8 w-full rounded-lg border border-slate-200 px-2 font-medium" aria-label={t("หัวข้อ", "Title")} />
      <div className="flex gap-1.5">
        <input type="date" value={p.date} onChange={(e) => onPatch(p.key, { date: e.target.value }, true)} className="h-8 flex-1 rounded-lg border border-slate-200 px-2 text-xs" aria-label={t("วันที่", "Date")} />
        <input type="time" value={p.time} onChange={(e) => onPatch(p.key, { time: e.target.value })} className="h-8 w-24 rounded-lg border border-slate-200 px-2 text-xs" aria-label={t("เวลา", "Time")} />
      </div>
      <select value={p.pillarId ?? ""} onChange={(e) => onPatch(p.key, { pillarId: e.target.value || null })} className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs" aria-label={t("แนว", "Style")}>
        <option value="">{t("— ไม่ระบุแนว —", "— No style —")}</option>
        {pillars.map((x) => <option key={x.id} value={x.id}>{t(x.name, x.name_en || x.name)}</option>)}
      </select>
      <div>
        <div className="mb-1 text-[11px] text-slate-500">{t("สินค้าในโพสต์ (ตัวแรก = หลัก)", "Products (first = main)")}</div>
        <div className="flex flex-wrap gap-1">
          {products.map((x) => {
            const on = p.productIds.includes(x.id);
            return (
              <button key={x.id} type="button" title={x.name}
                onClick={() => onPatch(p.key, { productIds: on ? p.productIds.filter((id) => id !== x.id) : [...p.productIds, x.id] })}
                className={`h-6 rounded-full border px-2 text-[11px] ${on ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-500"}`}>
                {on && "✓ "}{x.code}
              </button>
            );
          })}
          <button type="button" onClick={() => onPickProducts(p.key)} className="h-6 rounded-full border border-dashed border-violet-300 px-2 text-[11px] text-violet-700">＋ {t("เลือกสินค้า", "Pick product")}</button>
        </div>
      </div>
      <div>
        <div className="mb-1 text-[11px] text-slate-500">{t(`รูปของโพสต์ (${p.photos?.length ?? 0}/${MASS_POST_PHOTOS_MAX}) — แนบเข้าคอนเทนต์ตอนลงปฏิทิน`, `Photos (${p.photos?.length ?? 0}/${MASS_POST_PHOTOS_MAX}) — attached when added`)}</div>
        {!!p.photos?.length && (
          <div className="mb-1.5 flex flex-wrap gap-1">
            {p.photos.map((ph) => (
              <span key={ph.key} className="group relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r2ImageUrl(ph.key, 160) ?? ""} alt={ph.name} className="h-14 w-14 rounded-md border border-slate-200 object-cover" />
                <button type="button" onClick={() => removePhoto(p, ph.key)} aria-label={t("เอาออก", "Remove")}
                  className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs text-slate-600 shadow">×</button>
              </span>
            ))}
          </div>
        )}
        <ImageDropBox rz={rz} onFiles={(fs) => void upload(p, fs)} busy={busyKey === p.key} camera={false}
          title={t("ลากรูปมาวาง / เลือกรูป", "Drop or pick photos")} />
        {busyKey === p.key && prog && <UploadProgress {...prog} />}
      </div>
      <div className="space-y-0.5 text-[11px] text-slate-500">
        {p.captions.map((c) => (
          <div key={c.platform} className="flex items-start gap-1">
            <PlatformIcon code={c.platform} iconKey={platformMeta(c.platform)?.icon_key ?? null} size={12} />
            <span className="line-clamp-2">{c.caption.trim() || <i className="text-slate-400">{t(`${labelOf(c.platform)}: ยังไม่มีแคปชั่น`, `${labelOf(c.platform)}: no caption`)}</i>}</span>
          </div>
        ))}
        <div className="text-slate-400">{t("แก้แคปชั่นเต็ม ๆ ได้ในมุมมองตาราง", "Edit full captions in table view")}</div>
      </div>
      {p.issues.filter((x) => x.level !== "info").map((x, i) => <div key={i} className={`text-[11px] ${x.level === "error" ? "text-red-600" : "text-amber-700"}`}><Icon name="warning" /> {x.text}</div>)}
      {!p.blocked && skipDays.has(p.date) && <button type="button" onClick={() => onMoveOffSkip(p.key)} className="text-xs text-violet-700 hover:underline">{t("ย้ายไปวันว่างใกล้สุด", "Move to nearest open day")}</button>}
    </div>
  );

  return (
    <ScheduleBoard<MassPost & { id: string }>
      items={posts.map((p) => ({ ...p, id: p.key }))}
      getDate={(p) => p.date || null}
      onSchedule={(p, date) => { if (date) onPatch(p.key, { date }, true); }}
      renderCard={chip} renderChip={chip}
      renderPopView={(p, close) => editor(posts.find((x) => x.key === p.key) ?? p, close)}
      getSearchText={(p) => `${p.title} ${p.captions.map((c) => c.caption).join(" ")}`}
      getDotColor={(p) => platformMeta(p.captions[0]?.platform ?? "")?.color ?? "#7c3aed"}
      hint={t("ลากการ์ดไปวันอื่นเพื่อย้าย · กดการ์ดเพื่อแก้/แนบรูป/เปลี่ยนสินค้า", "Drag to move · click to edit, attach photos, change product")}
      maxPerDay={4} holidays initialDate={first} />
  );
}
