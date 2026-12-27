"use client";

// ============================================================
// 🔥 เทรนด์ (Creative Trends) — หน้ารายการ
// 2026-12-06 (เจ้าของขอ): เลิกใช้กระดานวาดเปล่า → ฟอร์มช่องจำกัด (TrendFields) · การ์ด = รูปปก · ชื่อ · แถบสี · เห็นเมื่อ
// เรียงใหม่ก่อน · เก็บเข้ากรุแทนการลบ (กู้คืนได้)
// ของกลาง: StandaloneShell · ERPModal · useSWRLite · useToast · EmptyState/ErrorState · CardGrid/CardViewBar · Choice · TrendFields · TrendCard
// ============================================================

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { useSWRLite, invalidateSWR } from "@/lib/swr-lite";
import { StandaloneShell } from "@/components/standalone-shell";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { listTrends, createTrend, updateTrend, listBrands, type TrendItem } from "../data";
import { EmptyState, ErrorState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { TrendFields, emptyTrendDraft, draftToPatch, type TrendDraft } from "./trend-form";
import { Choice } from "@/components/choice";
import { CardGrid, CardViewBar, useGalleryColumns } from "@/components/gallery-columns";
import { TrendCard, sortTrendsNewest } from "./trend-card";

type StatusFilter = "all" | "valid" | "expired" | "archived";

export default function TrendsPage() {
  const router = useRouter();
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canEdit = can("tasks.edit" as never);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const gallery = useGalleryColumns("trends", 4, "1rem");
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<TrendDraft>(emptyTrendDraft);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const trendsSWR = useSWRLite("creative:trends:all", () => listTrends({ all: true }));
  const brandsSWR = useSWRLite("creative:brands", () => listBrands());
  const trends = useMemo(() => [...(trendsSWR.data ?? [])].sort(sortTrendsNewest), [trendsSWR.data]);
  const brands = brandsSWR.data ?? [];

  // สถานะ: ใช้ได้อยู่ · หมดช่วง (เลยวัน "ใช้ได้ถึง") · ในกรุ — "ทั้งหมด" ไม่รวมในกรุ และเอาที่ยังใช้ได้ขึ้นก่อน
  const byStatus = useMemo(() => {
    const live = trends.filter((x) => x.is_active);
    const valid = live.filter((x) => x.is_valid), expired = live.filter((x) => !x.is_valid);
    return { all: [...valid, ...expired], valid, expired, archived: trends.filter((x) => !x.is_active) };
  }, [trends]);
  const shown = useMemo(() => {
    const list = byStatus[status];
    const s = q.trim().toLowerCase();
    if (!s) return list;
    return list.filter((x) => `${x.title} ${x.summary ?? ""} ${x.how_to_use ?? ""} ${x.brand_name ?? ""}`.toLowerCase().includes(s));
  }, [byStatus, status, q]);

  const openCreate = () => { setDraft(emptyTrendDraft()); setErr(null); setModalOpen(true); };
  const dirty = !!(draft.title || draft.ref_images.length || draft.colors.length || draft.summary || draft.how_to_use || draft.source_url);

  const save = useCallback(async () => {
    if (!draft.title.trim()) { setErr(t("กรุณาใส่ชื่อเทรนด์", "Please enter a trend name")); return; }
    setSaving(true); setErr(null);
    try {
      const created = await createTrend(draftToPatch(draft));
      setModalOpen(false);
      invalidateSWR("creative:trends");
      void trendsSWR.revalidate(true);
      toast.action(t(`เพิ่มเทรนด์ "${created.title}" แล้ว`, `Added "${created.title}"`), t("เปิด", "Open"), () => router.push(`/tasks/trends/${created.id}`));
    } catch (e) { setErr((e as Error).message); }
    finally { setSaving(false); }
  }, [draft, router, t, toast, trendsSWR]);

  const restore = useCallback(async (x: TrendItem) => {
    try { await updateTrend(x.id, { is_active: true }); invalidateSWR("creative:trends"); void trendsSWR.revalidate(true); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error((e as Error).message); }
  }, [t, toast, trendsSWR]);

  return (
    <StandaloneShell title={t("เทรนด์", "Trends")} icon="i:flame" accent="violet">
      <div className="border-b border-slate-200 bg-white px-4 py-5 sm:px-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900"><Icon value="i:flame" className="mr-1" />{t("เทรนด์", "Trends")}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {t("เก็บเทรนด์ที่เจอข้างนอก — รูปอ้างอิง · โทนสี · คืออะไร · เราจะใช้ยังไง", "Keep trends you spot — references, colours, what it is, how we use it")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a href="/tasks" className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 hover:bg-slate-50">← {t("งานทั้งหมด", "All tasks")}</a>
            {canEdit && (
              <button onClick={openCreate} className="h-10 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700">＋ {t("เพิ่มเทรนด์", "Add trend")}</button>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาเทรนด์...", "Search trends...")}
            className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-200 sm:w-64" />
          <Choice use="one" value={status} onChange={setStatus} collapseAtMobile={false}
            options={[
              { key: "all", label: "ทั้งหมด", label_en: "All", count: byStatus.all.length },
              { key: "valid", label: "ใช้ได้อยู่", label_en: "Current", count: byStatus.valid.length },
              { key: "expired", label: "หมดช่วง", label_en: "Expired", count: byStatus.expired.length },
              { key: "archived", label: "ในกรุ", label_en: "Archived", count: byStatus.archived.length },
            ]} />
        </div>
      </div>

      <div className="px-4 py-6 sm:px-8">
        {trendsSWR.error && trends.length === 0 ? (
          <ErrorState title={t("โหลดเทรนด์ไม่สำเร็จ", "Couldn't load trends")} onRetry={() => void trendsSWR.revalidate(true)} />
        ) : !trendsSWR.loading && shown.length === 0 ? (
          <EmptyState icon={<Icon value="i:flame" />} title={trends.length === 0 ? t("ยังไม่มีเทรนด์", "No trends yet") : t("ไม่พบเทรนด์ที่ตรงกับคำค้น", "No trends match")}
            hint={t("เจอเทรนด์ที่ไหน กดเพิ่มแล้วใส่รูปอ้างอิง โทนสี และวิธีที่เราจะใช้", "Add a trend with references, colours and how we'll use it")}
            action={canEdit ? { label: <>＋ {t("เพิ่มเทรนด์", "Add trend")}</>, onClick: openCreate } : undefined} />
        ) : (
          <>
            <CardViewBar gallery={gallery} count={t(`${shown.length} เทรนด์`, `${shown.length} trend(s)`)} />
            <CardGrid gallery={gallery} loading={trendsSWR.loading && trends.length === 0}>
            {shown.map((x) => <TrendCard key={x.id} trend={x} onOpen={() => router.push(`/tasks/trends/${x.id}`)} onRestore={canEdit ? () => void restore(x) : undefined} />)}
            </CardGrid>
          </>
        )}
      </div>

      <ERPModal open={modalOpen} onClose={() => !saving && setModalOpen(false)} size="xl" hasUnsavedChanges={dirty}
        title={t("เพิ่มเทรนด์", "Add trend")}
        description={t("กรอกแค่ชื่อก็บันทึกได้ — ที่เหลือมาเติมทีหลังได้", "Only the name is required")}
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <button onClick={() => !saving && setModalOpen(false)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button onClick={() => void save()} disabled={saving} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
              {saving ? t("กำลังบันทึก...", "Saving...") : t("บันทึก", "Save")}</button>
          </div>
        }>
        {err && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}
        <TrendFields value={draft} onChange={(p) => setDraft((d) => ({ ...d, ...p }))} brands={brands}
          onMessage={(type, m) => toast.show(m, type)} />
      </ERPModal>
    </StandaloneShell>
  );
}
