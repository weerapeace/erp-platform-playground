"use client";

/**
 * แท็บ "ลูกค้าบ่นอะไร" (ข้อเสนอ 3) — AI อ่านรีวิวที่มีข้อความ ≤ 4 ดาว (อ่านแต่ละรีวิวครั้งเดียว) → จัดกลุ่มต่อรุ่น
 * กด "จดเป็นปัญหาของสินค้า" = จดเข้า parent_sku_issues ตัวเดิม (คนเลือกทีละข้อ ระบบไม่จดเอง) · ย้อนได้จากแจ้งผลมุมจอ / ปุ่ม "ถอน"
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { IssueParentGroup } from "@/lib/review-center";
import { IssueModal } from "./reply-panel";

type IssuesData = { groups: IssueParentGroup[]; untagged: number; unmatched: number };

export function IssuesTab({ canReply, canAi, onShowReviews, version }: {
  canReply: boolean; canAi: boolean; onShowReviews: (parentId: string, q: string) => void; version: number;
}) {
  const toast = useToast();
  const [data, setData] = useState<IssuesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState<{ g: IssueParentGroup; text: string; ids: string[] } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch("/api/reviews?view=issues");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setData(j as IssuesData);
    } catch (e) { setError((e as Error).message || "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load, version]);

  const runAi = async () => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "ai_tags" }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "AI อ่านไม่สำเร็จ");
      toast.success(`AI อ่านแล้ว ${j.tagged} รีวิว${j.left ? ` · เหลือ ${j.left} (กดอีกรอบ)` : ""}`);
      await load();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const unlink = async (issueId: string, ids: string[]) => {
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "unissue", issue_id: issueId, review_ids: ids }) });
      if (!r.ok) throw new Error((await r.json()).error || "ถอนไม่สำเร็จ");
      toast.success("ถอนรีวิวเหล่านี้ออกจากปัญหาของสินค้าแล้ว");
      await load();
    } catch (e) { toast.error((e as Error).message); }
  };

  if (error) return <ErrorState title={error} onRetry={() => void load()} />;
  if (!data) return <LoadingState />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <span className="min-w-[14rem] flex-1">AI อ่านรีวิวที่มีข้อความ 1–4 ดาว แล้วสรุปเป็นป้ายปัญหาต่อรุ่น · กดจดเข้า “ปัญหาของสินค้า” ใน Parent SKU (ที่เดียวกับที่ฝ่ายผลิต/QC เห็น)</span>
        {canAi ? (
          <button type="button" onClick={() => void runAi()} disabled={busy || !data.untagged}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-200 bg-white px-3 text-blue-700 hover:bg-blue-50 disabled:opacity-40">
            <Icon name="ai" /> {busy ? "AI กำลังอ่าน…" : data.untagged ? `AI อ่านรีวิวใหม่ (${data.untagged})` : "อ่านครบแล้ว"}
          </button>
        ) : <span className="text-slate-400">ยังไม่มีสิทธิ์ใช้ AI อ่านรีวิว (ศูนย์ AI)</span>}
      </div>
      {data.unmatched > 0 && <p className="text-xs text-amber-700"><Icon name="warning" /> {data.unmatched} รีวิวที่มีปัญหา เป็นสินค้าบนร้านที่ยังไม่จับคู่รุ่น — <Link href="/master/platform-catalog" className="underline">จับคู่สินค้า</Link> แล้วจะขึ้นในนี้</p>}
      {data.groups.length === 0 && <EmptyState title="ยังไม่มีปัญหาที่ AI อ่านได้" hint={data.untagged ? "กด AI อ่านรีวิวใหม่ เพื่อเริ่มสรุป" : "รีวิวที่อ่านแล้วยังไม่มีใครบ่นเรื่องสินค้า"} />}
      <div className="grid gap-2 md:grid-cols-2">
        {data.groups.map((g) => (
          <div key={g.parent_id} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/master/parent-skus?open=${g.parent_id}`} target="_blank" className="text-sm font-medium text-slate-900 hover:underline">{g.parent_code || "(ไม่มีรหัส)"}</Link>
              {g.product && <span className="max-w-[16rem] truncate text-xs text-slate-500">{g.product}</span>}
              <span className="ml-auto text-xs text-slate-500">รีวิว {g.reviews}{g.avg != null ? ` · เฉลี่ย ${g.avg}★` : ""}{g.low ? ` · 1–3★ ${g.low}` : ""}</span>
            </div>
            <div className="mt-2 space-y-1.5">
              {g.tags.map((t) => (
                <div key={t.text} className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="text-slate-800">{t.text}</span>
                  <span className={`rounded px-1.5 text-[11px] ${t.review_ids.length >= 3 ? "bg-rose-100 text-rose-700" : "bg-amber-50 text-amber-800"}`}>×{t.review_ids.length}</span>
                  <span className="ml-auto flex gap-1">
                    <button type="button" onClick={() => onShowReviews(g.parent_id, t.text)} className="h-7 rounded-md border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">ดูรีวิว</button>
                    {t.recorded ? (
                      <>
                        <span className="inline-flex h-7 items-center rounded-md bg-emerald-50 px-2 text-xs text-emerald-700"><Icon name="done" /> จดแล้ว</span>
                        {canReply && t.issue_id && <button type="button" onClick={() => void unlink(t.issue_id!, t.review_ids)} title="ถอนรีวิวเหล่านี้ออกจากปัญหา (ถ้าจดจากรีวิวล้วนจะปิดรายการ)" className="h-7 rounded-md border border-slate-200 px-2 text-xs text-slate-500 hover:bg-slate-50">ถอน</button>}
                      </>
                    ) : canReply && (
                      <button type="button" onClick={() => setRec({ g, text: t.text, ids: t.review_ids })} className="h-7 rounded-md border border-amber-200 bg-amber-50 px-2 text-xs text-amber-800 hover:bg-amber-100"><Icon name="add" /> จดเป็นปัญหา</button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <IssueModal open={!!rec} onClose={() => setRec(null)} parentId={rec?.g.parent_id ?? null} parentCode={rec?.g.parent_code ?? null}
        reviewIds={rec?.ids ?? []} suggestions={rec ? [rec.text] : []} initial={rec?.text ?? ""} onDone={() => void load()} />
    </div>
  );
}
