"use client";

/**
 * 🎨 Creative Studio — หน้าโปรเจกต์ 1 งาน (กดการ์ด / ?p=<id>)
 *   แท็บ: ภาพรวม · รูปตัวอย่าง (รอบ 2: กระดานรูปใหญ่ + AI อ่านรูป) · แบบร่าง (รอบ 3: ผืนผ้าใบ + เวอร์ชัน + แม่แบบ) · ตัวหนังสือ (รอบ 5)
 *   แก้ข้อมูลโปรเจกต์ = ป๊อปเดิมของรอบ 1 · อนุมัติ/ส่งกลับแก้ ทำได้ที่หัวหน้า (มือถือก็ได้)
 */
import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ToneChip } from "@/components/tone-chip";
import { ScrollTabs } from "@/components/scroll-tabs";
import { formatDateTime } from "@/lib/date";
import { sizeText, statusInfo, type StudioListRow, type StudioSize, type StudioStatus } from "@/lib/creative-studio";
import { ReferenceBoard } from "./reference-board";
import { DraftBoard } from "./draft-board";
import { TypeBoard } from "./type-board";
import type { DraftInsert } from "@/lib/creative-studio-type";

type Tab = "overview" | "refs" | "drafts" | "type";

export function ProjectDetail({ row, phone, sizes, canEdit, canApprove, busy, onBack, onEdit, onStatus }: {
  row: StudioListRow; phone: boolean; sizes: StudioSize[]; canEdit: boolean; canApprove: boolean; busy: boolean;
  onBack: () => void; onEdit: () => void; onStatus: (to: StudioStatus) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("refs");
  /** รอบ 5: ชิ้นจากแท็บตัวหนังสือที่รอใส่ลงแบบร่าง (ใส่แล้วล้าง) */
  const [pendingInsert, setPendingInsert] = useState<DraftInsert | null>(null);
  const st = statusInfo(row.status);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
          <Icon name="arrow-left" /> {t("โปรเจกต์ทั้งหมด", "All projects")}
        </button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-slate-800">{row.name}</h1>
        <ToneChip tone={st.tone}>{t(st.th, st.en)}</ToneChip>
        {canApprove && row.status === "review" && (
          <>
            <button type="button" disabled={busy} onClick={() => onStatus("working")} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">{t("ส่งกลับแก้", "Send back")}</button>
            <button type="button" disabled={busy} onClick={() => onStatus("approved")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">{t("อนุมัติ", "Approve")}</button>
          </>
        )}
        <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
          <Icon name={canEdit ? "pencil" : "eye"} /> {canEdit ? t("แก้ข้อมูล", "Edit details") : t("ดูข้อมูล", "View details")}
        </button>
      </div>

      {/* มือถือ: แท็บโชว์ครบ เลื่อนซ้ายขวาได้ (เดิมย่อเป็นเมนู ทำให้หาแบบร่างไม่เจอ — ติชม UX 2026-12-05) · มีแค่ 4 แท็บ */}
      {/* w-0 min-w-full: แถบแท็บยาวไม่ดันความกว้างหน้าจอมือถือ (เลื่อนในแถบแทน) */}
      <div className="w-0 min-w-full">
      <ScrollTabs forceMobile={false} activeKey={tab} onChange={(k) => setTab(k as Tab)} ariaLabel={t("ส่วนของโปรเจกต์", "Project sections")}
        items={[
          { key: "overview", label: t("ภาพรวม", "Overview"), icon: "list" },
          { key: "refs", label: t("รูปตัวอย่าง", "References"), icon: "photo" },
          { key: "drafts", label: t("แบบร่าง", "Drafts"), icon: "palette" },
          { key: "type", label: t("ตัวหนังสือ", "Text"), icon: "typography" },
        ]} />
      </div>

      {tab === "overview" ? <Overview row={row} />
        : tab === "refs" ? <ReferenceBoard projectId={row.id} phone={phone} />
        : tab === "type" ? <TypeBoard project={row} phone={phone} onInsert={(x) => { setPendingInsert(x); setTab("drafts"); }} />
        : <DraftBoard project={row} phone={phone} defaultSizes={sizes} insert={pendingInsert} onInserted={() => setPendingInsert(null)} />}
    </div>
  );
}

function Overview({ row }: { row: StudioListRow }) {
  const t = useT();
  const line = (k: string, v: React.ReactNode) => (
    <div className="flex gap-3 py-2"><dt className="w-28 shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 flex-1 text-slate-800">{v || "—"}</dd></div>
  );
  return (
    <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-4 text-sm">
      {line(t("แบรนด์", "Brand"), row.brand_name)}
      {line(t("ขนาด", "Sizes"), row.sizes.length ? row.sizes.map(sizeText).join(" · ") : null)}
      {line(t("สินค้า", "Products"), row.products.length ? row.products.map((p) => `${p.code} ${p.name}`).join(", ") : null)}
      {line(t("ใบงาน Creative", "Creative task"), row.creative_task && (
        <Link href={`/tasks?task=${row.creative_task.id}`} className="text-violet-600 hover:underline">{row.creative_task.task_no || t("ใบงาน", "Task")} · {row.creative_task.title}</Link>
      ))}
      {line(t("โน้ต", "Note"), row.note && <span className="whitespace-pre-wrap">{row.note}</span>)}
      {line(t("แก้ล่าสุด", "Last updated"), `${row.created_by_name ? t(`สร้างโดย ${row.created_by_name} · `, `Created by ${row.created_by_name} · `) : ""}${formatDateTime(row.updated_at)}`)}
    </dl>
  );
}
