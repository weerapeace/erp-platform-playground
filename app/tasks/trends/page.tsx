"use client";

// ============================================================
// เทรนด์ (Creative Trends) — หน้ารวม
// 2027-01-02 (เจ้าของเลือกแบบ A): แยก 2 ชั้น ประเภท → หมวดย่อย (ThemeBrowse) · รายการเดิมอยู่มุมมอง "ช่วง" (TrendPeriods)
// ของกลาง: StandaloneShell · Choice · useRememberedTab (?view=)
// ============================================================
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Choice } from "@/components/choice";
import { useAuth } from "@/components/auth";
import { StandaloneShell } from "@/components/standalone-shell";
import { useRememberedTab } from "@/lib/use-remembered-tab";
import { ThemeBrowse } from "./theme-browse";
import { TrendPeriods } from "./trend-periods";

const VIEWS = ["themes", "periods"] as const;

export default function TrendsPage() {
  const t = useT();
  const { can } = useAuth();
  const canEdit = can("tasks.edit" as never);
  const [view, setView] = useRememberedTab("trends-view", VIEWS, "themes", { param: "view" });
  return (
    <StandaloneShell title={t("เทรนด์", "Trends")} icon="i:flame" accent="violet">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-5 sm:px-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900"><Icon value="i:flame" className="mr-1" />{t("เทรนด์", "Trends")}</h1>
          <p className="mt-1 text-sm text-slate-500">{t("รูปอ้างอิงแยกตามประเภทและหมวด พร้อมโทนสีและวิธีใช้", "References sorted by type and category, with colours and how we use them")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Choice use="one" value={view} onChange={setView} options={[
            { key: "themes", label: "ตามประเภท", label_en: "By type" },
            { key: "periods", label: "ตามช่วง", label_en: "By period" },
          ]} />
          <a href="/tasks" className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 hover:bg-slate-50">← {t("งานทั้งหมด", "All tasks")}</a>
        </div>
      </div>
      <div className="px-4 py-5 sm:px-8">{view === "themes" ? <ThemeBrowse canEdit={canEdit} /> : <TrendPeriods canEdit={canEdit} />}</div>
    </StandaloneShell>
  );
}
