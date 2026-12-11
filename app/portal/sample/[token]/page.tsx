"use client";
// ============================================================
// isgtrading.com/portal/sample/<token> — ลิงก์แชร์งานตัวอย่างรายใบ (เจ้าของเลือก 2026-12-11 ข้อ 4)
//   ไม่ต้องล็อกอิน · ดูอย่างเดียว (รูป · สถานะ · ใบเสนอราคา · คอมเมนต์) · หมดอายุ/ถูกยกเลิก = บอกให้ขอลิงก์ใหม่
//   พนักงานสร้างลิงก์ที่ใบงานออกแบบ (ปุ่ม "ลิงก์ให้ลูกค้า") · API /api/sample-share · หน้ารายละเอียด = app/a/portal/sample-detail-view.tsx
//   อยากพิมพ์ตอบ/อนุมัติ → เข้าพอร์ทัลลูกค้า (/portal)
// ============================================================
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { LangToggle, useT } from "@/components/i18n";
import { PORTAL_WEB_PATH } from "@/lib/customer-portal-access";
import type { PortalSampleDetail } from "@/lib/customer-portal/samples-shared";
import { SampleDetailView, fmtSampleDate } from "@/app/a/portal/sample-detail-view";

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/sample-share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
  return j.data as T;
}

export default function SampleSharePage() {
  const t = useT();
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<{ loading: boolean; item?: PortalSampleDetail; expires?: string; error?: string }>({ loading: true });
  const load = useCallback(() => {
    setState({ loading: true });
    post<{ item: PortalSampleDetail; expires_at: string }>({ token })
      .then((d) => setState({ loading: false, item: d.item, expires: d.expires_at }))
      .catch((e: unknown) => setState({ loading: false, error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ" }));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const s = state.item;
  return (
    <main className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Icon name="palette" size={18} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-800">{t("งานตัวอย่าง ISG", "ISG sample")}</div>
            {state.expires && <div className="text-[11px] text-slate-400">{t(`ลิงก์ใช้ได้ถึง ${fmtSampleDate(state.expires, "th")}`, `Link valid until ${fmtSampleDate(state.expires, "en")}`)}</div>}
          </div>
          <LangToggle />
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-4">
        {state.loading && <LoadingState label={t("กำลังโหลด…", "Loading…")} />}
        {state.error && <ErrorState title={t("เปิดลิงก์นี้ไม่ได้", "Couldn't open this link")} hint={state.error} onRetry={load} />}
        {s && (
          <>
            <SampleDetailView s={s} multiBrand={false}
              onViewQuote={(quoteId) => post<{ html: string; file_name: string }>({ token, quote_id: quoteId })} />
            <p className="mt-6 text-center text-xs text-slate-500">
              {t("อยากตอบกลับ อนุมัติ หรือขอแก้ → ", "To reply, approve or request changes → ")}
              <a href={PORTAL_WEB_PATH} className="text-sky-700 underline">{t("เข้าพอร์ทัลลูกค้า", "open the customer portal")}</a>
              {t(" หรือทักแชตไลน์บริษัท", " or message us on LINE")}
            </p>
          </>
        )}
      </div>
    </main>
  );
}
