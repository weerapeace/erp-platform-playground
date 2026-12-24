"use client";
/** ตัวหน้า /tasks/samples/customer: เช็กสิทธิ์ + เลือกแบรนด์ (จำในลิงก์ ?brand=) → CustomerGallerySettings */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { albumFullName, type SampleAlbum } from "@/lib/sample-images";
import { loadSamples, type SampleData } from "../api";
import { CustomerGallerySettings } from "./index";
import { btn } from "./shared";

export function CustomerSettingsPage() {
  const t = useT(), { can, permsReady } = useAuth();
  const canView = can("assets.view"), canEdit = can("assets.edit");
  const [data, setData] = useState<SampleData | null>(null), [error, setError] = useState<string | null>(null);
  const [brandId, setBrandId] = useState<string | null>(null), [dirty, setDirty] = useState(false);
  const load = useCallback(async () => { setError(null); try { setData(await loadSamples(null)); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { if (permsReady && canView) void load(); }, [permsReady, canView, load]);
  // เฉพาะแบรนด์ที่มีอัลบั้มตัวอย่าง
  const brands = useMemo(() => { const has = new Set(data?.albums.map((a) => a.brand_id)); return (data?.brands ?? []).filter((b) => has.has(b.id)); }, [data]);
  useEffect(() => {
    if (!data || brandId) return;
    const want = new URLSearchParams(window.location.search).get("brand");
    setBrandId(brands.find((b) => b.id === want)?.id ?? (brands.length === 1 ? brands[0].id : null));
  }, [data, brands, brandId]);
  const choose = (id: string) => { const u = new URL(window.location.href); u.searchParams.set("brand", id); window.history.replaceState(window.history.state, "", u); setBrandId(id); };
  const brand = brands.find((b) => b.id === brandId);
  const nameOf = (a: SampleAlbum) => albumFullName(a, data?.brands.find((b) => b.id === a.brand_id)?.name);

  if (permsReady && !canView) return <EmptyState icon={<Icon value="i:lock" />} title={t("คุณไม่มีสิทธิ์ดูคลังไฟล์", "You can't view the file library")} hint={t("ขอสิทธิ์ \"ดูคลังไฟล์\" จากแอดมิน", "Ask an admin for file library access")} />;
  if (error) return <ErrorState title={t("โหลดแบรนด์ไม่สำเร็จ", "Could not load brands")} hint={error} onRetry={() => void load()} />;
  if (!data) return <LoadingState className="py-16" />;
  return (
    <>
      <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center gap-2 px-3 pt-3 sm:px-5">
        <a href="/tasks/samples" className={btn}><Icon value="i:arrow-left" />SAMPLE Images</a>
        {brands.length > 1 && <Choice use="one" value={brandId} onChange={choose} disabled={dirty} placeholder={t("เลือกแบรนด์", "Choose a brand")} options={brands.map((b) => ({ key: b.id, label: b.name }))} />}
        {dirty && brands.length > 1 && <span className="text-[12.5px] text-slate-500">{t("บันทึกก่อนเปลี่ยนแบรนด์", "Save before switching brand")}</span>}
      </div>
      {brand ? <CustomerGallerySettings key={brand.id} brandId={brand.id} brandName={brand.name} albums={data.albums} nameOf={nameOf} canEdit={canEdit} onDirty={setDirty} />
        : <EmptyState title={brands.length ? t("เลือกแบรนด์ที่จะตั้งค่า", "Choose a brand to set up") : t("ยังไม่มีแบรนด์ที่มีอัลบั้มตัวอย่าง", "No brand has sample albums yet")} />}
    </>
  );
}
