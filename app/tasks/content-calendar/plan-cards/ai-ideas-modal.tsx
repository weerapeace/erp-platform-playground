"use client";
// ============================================================
// ✨ "ให้ AI ช่วยคิด" — ป๊อปในปฏิทินคอนเทนต์ (ปฏิทินรวมแผน · เจ้าของเลือก 2026-12-14 ข้อ 6 + C)
//   ติ๊กข้อมูลที่ให้ AI ดู (ยอดขาย · สต็อกค้าง · เทรนด์ที่บันทึก · ให้ AI หาเทรนด์ใหม่ · เป้าที่ยังไม่ถึง) + ช่องวางเทรนด์
//   → /api/ai/plan-ideas บันทึกเป็นข้อเสนอ (การ์ดชมพูในปฏิทิน) · ล่างป๊อป = ข้อเสนอที่ยังไม่ตอบ รับ/ไม่รับทีละใบหรือทั้งหมด
//   ข้อเสนอค้างไว้จนกว่าจะตอบ (เป็นแถวในฐานข้อมูล) — ปิดป๊อป/เปิดใหม่ยังอยู่
// ============================================================
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { postTypeLabel } from "@/lib/creative-tasks";
import type { ContentItem } from "../../data";
import type { TargetRow } from "./use-plan-targets";

type UseKey = "sales" | "stock" | "trends" | "ai_trends" | "targets";

export function AiIdeasModal({ open, onClose, ym, brandId, brandName, platforms, targets, proposals, onCreated, onAccept, onReject, onOpen, canEdit, canDelete }: {
  open: boolean; onClose: () => void;
  ym: string; brandId: string | null; brandName: string | null;
  platforms: { code: string; label: string }[];
  targets: TargetRow[];
  proposals: ContentItem[];
  onCreated: (n: number) => void;
  onAccept: (ids: string[], asReal?: boolean) => void;
  onReject: (ids: string[]) => void;
  onOpen: (id: string) => void;
  canEdit: boolean; canDelete: boolean;
}) {
  const t = useT();
  const [use, setUse] = useState<Record<UseKey, boolean>>({ sales: true, stock: true, trends: true, ai_trends: false, targets: true });
  const [pasted, setPasted] = useState("");
  const [count, setCount] = useState(8);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const unmet = targets.filter((r) => r.count < r.goal);
  const OPTS: { k: UseKey; th: string; en: string; hint?: string }[] = [
    { k: "sales", th: "ยอดขาย (ขายดี / ขายช้า)", en: "Sales (best / slow sellers)" },
    { k: "stock", th: "สต็อกค้าง", en: "Stuck stock" },
    { k: "trends", th: "เทรนด์ที่บันทึกไว้ (บอร์ดเทรนด์)", en: "Saved trends (trend board)" },
    { k: "ai_trends", th: "ให้ AI หาเทรนด์ใหม่เอง", en: "Let AI suggest new trends", hint: t("จากความรู้ของ AI — ไม่ได้ค้นเว็บสด", "From the AI's own knowledge — not a live web search") },
    { k: "targets", th: `เป้าเดือนที่ยังไม่ถึง (${unmet.length})`, en: `Unmet monthly targets (${unmet.length})` },
  ];

  const run = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch("/api/ai/plan-ideas", { method: "POST", body: JSON.stringify({
        brand_id: brandId, month: ym, count, platforms, use, pasted,
        targets_unmet: unmet.map((r) => ({ label: r.label, count: r.count, goal: r.goal })),
      }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("ให้ AI คิดไม่สำเร็จ ลองใหม่", "AI ideas failed, try again"));
      onCreated(j.data?.created ?? 0);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const ids = proposals.map((p) => p.id);
  return (
    <ERPModal open={open} onClose={() => !busy && onClose()} size="lg" title={t("ให้ AI ช่วยคิดแผน", "AI plan ideas")}>
      <div className="space-y-3">
        <p className="text-xs text-slate-500">
          {t(`เดือน ${ym}${brandName ? ` · แบรนด์ ${brandName}` : " · ทุกแบรนด์ (เลือกแบรนด์ด้านบนจะแม่นกว่า)"} — ไอเดียจะขึ้นเป็นการ์ดชมพู ยังไม่ใช่แผนจนกว่าจะกดรับ`, `Month ${ym}${brandName ? ` · ${brandName}` : " · all brands"} — ideas show as pink cards until you accept them`)}
        </p>
        {err && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {OPTS.map((o) => (
            <label key={o.k} className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-sm cursor-pointer ${use[o.k] ? "border-pink-300 bg-pink-50/60" : "border-slate-200"}`}>
              <input type="checkbox" className="mt-0.5" checked={use[o.k]} onChange={(e) => setUse({ ...use, [o.k]: e.target.checked })} />
              <span>{t(o.th, o.en)}{o.hint && <span className="block text-[11px] text-slate-400">{o.hint}</span>}</span>
            </label>
          ))}
        </div>
        <label className="block"><span className="text-xs text-slate-500">{t("วางเทรนด์/ไอเดียที่เจอมาเอง (ไม่บังคับ)", "Paste trends or ideas you found (optional)")}</span>
          <textarea rows={3} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={t("เช่น ลิงก์คลิปที่กำลังฮิต / เทศกาลที่กำลังมา / คำที่คนค้นเยอะ", "e.g. trending clips, upcoming festivals, popular searches")} className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">{t("จำนวนไอเดีย", "How many ideas")}</span>
          <input type="number" min={3} max={15} value={count} onChange={(e) => setCount(Math.min(15, Math.max(3, Number(e.target.value) || 8)))} className="h-8 w-16 rounded-lg border border-slate-200 px-2 text-sm" />
          <button type="button" onClick={() => void run()} disabled={busy || !canEdit}
            className="ml-auto h-9 px-4 rounded-lg bg-pink-600 text-white text-sm font-medium hover:bg-pink-700 disabled:opacity-50 inline-flex items-center gap-1.5">
            <Icon value="i:sparkles" />{busy ? t("AI กำลังคิด...", "AI is thinking...") : t("ให้ AI คิดเลย", "Get ideas")}
          </button>
        </div>
        <p className="text-[11px] text-slate-400">{t("มีค่าใช้จ่าย AI เล็กน้อยต่อครั้ง", "Small AI cost per run")}</p>

        <div className="border-t border-slate-100 pt-3">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">{t(`ข้อเสนอที่ยังไม่ตอบ (${proposals.length})`, `Unanswered ideas (${proposals.length})`)}</span>
            {proposals.length > 0 && canEdit && <button type="button" onClick={() => onAccept(ids)} className="ml-auto h-7 px-2.5 rounded-lg border border-pink-300 bg-pink-50 text-pink-800 text-xs hover:bg-pink-100">{t("รับทั้งหมดเป็นแผน", "Accept all as plans")}</button>}
            {proposals.length > 0 && canDelete && <button type="button" onClick={() => onReject(ids)} className="h-7 px-2.5 rounded-lg border border-slate-200 text-slate-500 text-xs hover:bg-slate-50">{t("ไม่รับทั้งหมด", "Dismiss all")}</button>}
          </div>
          {proposals.length === 0 ? <p className="py-3 text-center text-xs text-slate-300">{t("ยังไม่มีข้อเสนอ", "No ideas yet")}</p> : (
            <ul className="max-h-[40vh] space-y-1.5 overflow-y-auto pr-0.5">
              {proposals.map((p) => (
                <li key={p.id} className="rounded-lg border border-dashed border-pink-400 bg-pink-50 px-2.5 py-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => onOpen(p.id)} className="min-w-0 flex-1 text-left text-sm font-medium text-pink-900 hover:underline truncate">
                      <Icon value="i:sparkles" size={11} className="mr-1" />{p.title}
                    </button>
                    <span className="text-[11px] text-slate-500">{p.scheduled_at ? p.scheduled_at.slice(5, 10).split("-").reverse().join("/") : t("ไม่ผูกวัน", "no date")}{p.post_type ? ` · ${postTypeLabel(p.post_type)}` : ""}</span>
                    {canEdit && <button type="button" onClick={() => onAccept([p.id])} className="h-6 px-2 rounded border border-pink-300 bg-white text-[11px] text-pink-800 hover:bg-pink-100">{t("รับ", "Accept")}</button>}
                    {canEdit && <button type="button" onClick={() => onAccept([p.id], true)} className="h-6 px-2 rounded border border-emerald-300 bg-white text-[11px] text-emerald-800 hover:bg-emerald-50">{t("รับเป็นของจริง", "Accept as real")}</button>}
                    {canDelete && <button type="button" onClick={() => onReject([p.id])} className="h-6 px-2 rounded border border-slate-200 bg-white text-[11px] text-slate-500 hover:bg-slate-50" aria-label={t("ไม่รับ", "Dismiss")}>✕</button>}
                  </div>
                  {p.plan_reason && <p className="mt-0.5 text-[11px] text-pink-700/80">{t("เหตุผล", "Why")}: {p.plan_reason}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </ERPModal>
  );
}
